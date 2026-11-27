import "server-only";

import { z } from "zod";

import { gmailCallbackUrl } from "../app-url";
import { constantTimeEqual, createPkcePair, generateToken, Sealer, SealError } from "../crypto";
import { db } from "../db";
import { gmailConfig, type GmailConfig } from "../env";
import { AppError, notFound } from "../errors";
import { log } from "../logger";

import { GmailAccessRevokedError, GoogleApiError, GoogleClient } from "./google";
import { buildMimeMessage, toGmailRaw, type Mailbox } from "./mime";
import type { RenderedEmail } from "./templates";

/**
 * Connecting an organizer's Gmail account to one exchange, and sending through it.
 *
 * The flow is OAuth 2.0 authorization code with PKCE:
 *
 *   1. `startGmailConnection` creates a random `state` and a PKCE verifier, seals both (with the
 *      organizer token and an expiry) into a cookie, and returns Google's consent URL.
 *   2. Google redirects back with `code` and `state`. `finishGmailConnection` opens the cookie,
 *      checks the state matches and has not expired, and exchanges the code for a refresh token.
 *   3. The refresh token is sealed against the event id and stored. Nothing else is kept: access
 *      tokens are requested fresh whenever something needs sending.
 *
 * The cookie is what ties the redirect to the browser that started the flow. A stolen `code`
 * is useless without the verifier, and a forged callback is rejected because the attacker
 * cannot produce a sealed cookie with a matching `state`.
 */

const FLOW_LIFETIME_MS = 10 * 60 * 1000;

const flowStateSchema = z.object({
  state: z.string().min(1),
  verifier: z.string().min(1),
  adminToken: z.string().min(1),
  expiresAt: z.number(),
});

function requireConfig(): GmailConfig {
  const config = gmailConfig();
  if (!config) {
    throw new AppError("email-unavailable", "Sending email isn't set up on this site.");
  }
  return config;
}

function clientFor(config: GmailConfig): GoogleClient {
  return new GoogleClient({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: gmailCallbackUrl(),
  });
}

// ---------------------------------------------------------------------------------------------
// Connecting
// ---------------------------------------------------------------------------------------------

export interface GmailConnectionStart {
  /** Google's consent screen. */
  readonly authorizationUrl: string;
  /** Sealed flow state for the short-lived cookie. */
  readonly flowCookie: string;
  readonly flowLifetimeSeconds: number;
}

export async function startGmailConnection(adminToken: string): Promise<GmailConnectionStart> {
  const config = requireConfig();
  const event = await db().event.findUnique({ where: { adminToken }, select: { id: true } });
  if (!event) throw notFound("exchange");

  const state = generateToken();
  const { verifier, challenge } = createPkcePair();
  const flow: z.input<typeof flowStateSchema> = {
    state,
    verifier,
    adminToken,
    expiresAt: Date.now() + FLOW_LIFETIME_MS,
  };

  return {
    authorizationUrl: clientFor(config).authorizationUrl({ state, codeChallenge: challenge }),
    flowCookie: new Sealer(config.encryptionKey).seal(JSON.stringify(flow), "oauth-state"),
    flowLifetimeSeconds: FLOW_LIFETIME_MS / 1000,
  };
}

export type GmailConnectionOutcome =
  | { readonly status: "connected"; readonly adminToken: string; readonly address: string }
  /** The flow failed after we learned which exchange it was for, so we can send them back. */
  | { readonly status: "failed"; readonly adminToken: string; readonly reason: GmailFailure }
  /** We cannot tell which exchange this was for (no cookie, or a forged one). */
  | { readonly status: "rejected"; readonly reason: GmailFailure };

export type GmailFailure = "cancelled" | "expired" | "permission-missing" | "error";

export async function finishGmailConnection(input: {
  readonly code: string | null;
  readonly state: string | null;
  readonly error: string | null;
  readonly flowCookie: string | undefined;
}): Promise<GmailConnectionOutcome> {
  const config = requireConfig();

  const flow = openFlowCookie(config, input.flowCookie);
  if (!flow) return { status: "rejected", reason: "expired" };
  const { adminToken } = flow;

  if (flow.expiresAt < Date.now()) return { status: "failed", adminToken, reason: "expired" };
  if (!input.state || !constantTimeEqual(input.state, flow.state)) {
    log.warn("gmail.connect.state-mismatch");
    return { status: "rejected", reason: "error" };
  }
  // The organizer pressed "Cancel" on Google's screen.
  if (input.error || !input.code) return { status: "failed", adminToken, reason: "cancelled" };

  const event = await db().event.findUnique({ where: { adminToken }, select: { id: true } });
  if (!event) return { status: "rejected", reason: "error" };

  try {
    const grant = await clientFor(config).exchangeCode({
      code: input.code,
      codeVerifier: flow.verifier,
    });
    const refreshTokenCiphertext = new Sealer(config.encryptionKey).seal(
      grant.refreshToken,
      "gmail-refresh-token",
      event.id,
    );
    const credential = {
      gmailAddress: grant.email,
      refreshTokenCiphertext,
      connectedAt: new Date(),
      revokedAt: null,
    };
    await db().gmailCredential.upsert({
      where: { eventId: event.id },
      create: { eventId: event.id, ...credential },
      update: credential,
    });
    log.info("gmail.connected", { eventId: event.id });
    return { status: "connected", adminToken, address: grant.email };
  } catch (error) {
    log.error("gmail.connect.failed", error, { eventId: event.id });
    const permissionMissing = error instanceof GoogleApiError && error.status === 403;
    return {
      status: "failed",
      adminToken,
      reason: permissionMissing ? "permission-missing" : "error",
    };
  }
}

function openFlowCookie(
  config: GmailConfig,
  cookie: string | undefined,
): z.output<typeof flowStateSchema> | null {
  if (!cookie) return null;
  try {
    const opened = new Sealer(config.encryptionKey).open(cookie, "oauth-state");
    const parsed = flowStateSchema.safeParse(JSON.parse(opened));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    if (error instanceof SealError || error instanceof SyntaxError) return null;
    throw error;
  }
}

/** Removes the connection and asks Google to forget the authorization. */
export async function disconnectGmail(adminToken: string): Promise<void> {
  const config = requireConfig();
  const event = await db().event.findUnique({
    where: { adminToken },
    select: { id: true, gmailCredential: { select: { refreshTokenCiphertext: true } } },
  });
  if (!event) throw notFound("exchange");
  if (!event.gmailCredential) return;

  // Delete first: whatever Google says, this app can no longer send as the organizer.
  await db().gmailCredential.delete({ where: { eventId: event.id } });
  try {
    const refreshToken = new Sealer(config.encryptionKey).open(
      event.gmailCredential.refreshTokenCiphertext,
      "gmail-refresh-token",
      event.id,
    );
    const revoked = await clientFor(config).revoke(refreshToken);
    log.info("gmail.disconnected", { eventId: event.id, revokedAtGoogle: revoked });
  } catch (error) {
    log.warn("gmail.disconnect.revoke-skipped", { eventId: event.id, reason: String(error) });
  }
}

// ---------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------

export interface GmailSession {
  /** The connected address, which is who the emails come from. */
  readonly address: string;
  /** Sends one email. Throws `AppError` if Google has cut off access, `GoogleApiError` otherwise. */
  send(to: Mailbox, email: RenderedEmail): Promise<void>;
}

/**
 * Prepares to send for one event: loads the connection and gets a fresh access token, once.
 * A batch of invitations shares the session, so it costs a single token request.
 */
export async function openGmailSession(eventId: string): Promise<GmailSession> {
  const config = requireConfig();
  const credential = await db().gmailCredential.findUnique({ where: { eventId } });
  if (!credential) {
    throw new AppError("email-unavailable", "Connect a Gmail account first to send emails.");
  }
  if (credential.revokedAt) throw accessLost();

  const sealer = new Sealer(config.encryptionKey);
  const client = clientFor(config);
  const markRevoked = async (): Promise<void> => {
    await db().gmailCredential.update({ where: { eventId }, data: { revokedAt: new Date() } });
    log.warn("gmail.access-revoked", { eventId });
  };

  let accessToken: string;
  try {
    const refreshToken = sealer.open(
      credential.refreshTokenCiphertext,
      "gmail-refresh-token",
      eventId,
    );
    accessToken = await client.refreshAccessToken(refreshToken);

    // Tokens stored by version 1 are re-sealed in the current format the first time they work.
    if (Sealer.isLegacy(credential.refreshTokenCiphertext)) {
      await db().gmailCredential.update({
        where: { eventId },
        data: { refreshTokenCiphertext: sealer.seal(refreshToken, "gmail-refresh-token", eventId) },
      });
    }
  } catch (error) {
    if (error instanceof GmailAccessRevokedError || error instanceof SealError) {
      await markRevoked();
      throw accessLost();
    }
    throw error;
  }

  return {
    address: credential.gmailAddress,
    async send(to, email) {
      const message = buildMimeMessage({
        from: { address: credential.gmailAddress },
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
      try {
        await client.sendMessage(accessToken, toGmailRaw(message));
      } catch (error) {
        if (error instanceof GmailAccessRevokedError) {
          await markRevoked();
          throw accessLost();
        }
        throw error;
      }
    },
  };
}

function accessLost(): AppError {
  return new AppError(
    "email-unavailable",
    "Gmail is no longer connected for this exchange. Connect it again to send emails.",
  );
}
