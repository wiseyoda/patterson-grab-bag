import "server-only";

import { z } from "zod";

/**
 * A thin, typed client for the three Google endpoints the app talks to: the OAuth consent
 * screen, the OAuth token endpoint, and Gmail's `messages.send`.
 *
 * Scopes requested:
 *
 *   openid email   to learn which address was connected (shown to the organizer)
 *   gmail.send     to send the invitations; it cannot read, search or delete any mail
 */

const AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOCATION_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const SEND_ENDPOINT = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const SCOPES = ["openid", "email", GMAIL_SEND_SCOPE];

/** Google no longer accepts the stored authorization: the organizer has to connect again. */
export class GmailAccessRevokedError extends Error {
  override readonly name = "GmailAccessRevokedError";
}

/** Any other failure talking to Google. `retryable` is true for rate limits and outages. */
export class GoogleApiError extends Error {
  override readonly name = "GoogleApiError";

  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
});

const errorResponse = z.object({
  error: z.union([z.string(), z.object({ message: z.string().optional() })]).optional(),
  error_description: z.string().optional(),
});

const idTokenClaims = z.object({
  email: z.email(),
  email_verified: z.union([z.boolean(), z.literal("true"), z.literal("false")]).optional(),
});

export interface GoogleClientOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  /** Replaceable so tests never touch the network. */
  readonly fetch?: typeof fetch;
}

export interface AuthorizationGrant {
  readonly refreshToken: string;
  readonly accessToken: string;
  readonly email: string;
}

export class GoogleClient {
  readonly #options: GoogleClientOptions;
  readonly #fetch: typeof fetch;

  constructor(options: GoogleClientOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  /** The consent-screen URL to send the organizer to. */
  authorizationUrl(input: { state: string; codeChallenge: string }): string {
    const query = new URLSearchParams({
      client_id: this.#options.clientId,
      redirect_uri: this.#options.redirectUri,
      response_type: "code",
      scope: SCOPES.join(" "),
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: "S256",
      // "offline" plus "consent" is what makes Google return a refresh token every time.
      access_type: "offline",
      prompt: "consent",
    });
    return `${AUTHORIZATION_ENDPOINT}?${query.toString()}`;
  }

  /** Swaps the authorization code from the redirect for tokens. */
  async exchangeCode(input: { code: string; codeVerifier: string }): Promise<AuthorizationGrant> {
    const tokens = await this.#requestTokens({
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: this.#options.redirectUri,
    });

    const grantedScopes = (tokens.scope ?? "").split(/\s+/);
    if (!grantedScopes.includes(GMAIL_SEND_SCOPE)) {
      throw new GoogleApiError("The permission to send email was not granted", 403, false);
    }
    if (!tokens.refresh_token || !tokens.id_token) {
      throw new GoogleApiError("Google did not return a refresh token and identity", 502, false);
    }
    return {
      refreshToken: tokens.refresh_token,
      accessToken: tokens.access_token,
      email: readEmailClaim(tokens.id_token),
    };
  }

  /** A short-lived access token for sending. Throws `GmailAccessRevokedError` if cut off. */
  async refreshAccessToken(refreshToken: string): Promise<string> {
    const tokens = await this.#requestTokens({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    return tokens.access_token;
  }

  /** Tells Google to forget the authorization. Best effort: local removal does not depend on it. */
  async revoke(refreshToken: string): Promise<boolean> {
    try {
      const response = await this.#fetch(REVOCATION_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(10_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Sends one message. `raw` is the base64url RFC 5322 message from `toGmailRaw`. */
  async sendMessage(accessToken: string, raw: string): Promise<void> {
    const response = await this.#fetch(SEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return;

    const detail = await readError(response);
    if (response.status === 401) throw new GmailAccessRevokedError(detail);
    throw new GoogleApiError(
      detail,
      response.status,
      response.status === 429 || response.status >= 500,
    );
  }

  async #requestTokens(
    parameters: Record<string, string>,
  ): Promise<z.output<typeof tokenResponse>> {
    const response = await this.#fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.#options.clientId,
        client_secret: this.#options.clientSecret,
        ...parameters,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const body = errorResponse.safeParse(await response.json().catch(() => ({})));
      const code = body.success && typeof body.data.error === "string" ? body.data.error : "";
      // "invalid_grant" covers revoked, expired and already-used authorizations alike.
      if (code === "invalid_grant") {
        throw new GmailAccessRevokedError(
          (body.success ? body.data.error_description : undefined) ?? "invalid_grant",
        );
      }
      throw new GoogleApiError(
        `Token request failed: ${code || `HTTP ${response.status}`}`,
        response.status,
        response.status === 429 || response.status >= 500,
      );
    }

    const parsed = tokenResponse.safeParse(await response.json());
    if (!parsed.success) throw new GoogleApiError("Unexpected token response", 502, false);
    return parsed.data;
  }
}

/**
 * Reads the email address from an ID token. The token came straight from Google's token
 * endpoint over TLS in exchange for our client secret, so its signature does not need checking
 * (Google's own guidance for this flow); it is only parsed.
 */
function readEmailClaim(idToken: string): string {
  const payload = idToken.split(".")[1];
  if (!payload) throw new GoogleApiError("Malformed ID token", 502, false);

  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new GoogleApiError("Malformed ID token", 502, false);
  }
  const claims = idTokenClaims.safeParse(json);
  if (!claims.success) throw new GoogleApiError("The ID token has no email address", 502, false);
  return claims.data.email.toLowerCase();
}

async function readError(response: Response): Promise<string> {
  const body = errorResponse.safeParse(await response.json().catch(() => ({})));
  if (body.success && typeof body.data.error === "object" && body.data.error.message) {
    return body.data.error.message;
  }
  return `Gmail responded with HTTP ${response.status}`;
}
