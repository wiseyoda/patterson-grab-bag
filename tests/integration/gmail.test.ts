import { createCipheriv, randomBytes } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/server/db";
import { drawEvent, resetDraw } from "@/server/draw";
import {
  disconnectGmail,
  finishGmailConnection,
  startGmailConnection,
} from "@/server/gmail/connection";
import {
  clearInvitation,
  markInvitedByLink,
  sendInviteEmails,
  sendOrganizerLinkEmail,
} from "@/server/invitations";
import { consumeRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { openMatch } from "@/server/reveal";

import {
  createExchange,
  expectAppError,
  id,
  organizerEvent,
  token,
  type Exchange,
} from "./helpers";

/**
 * A stand-in for Google. Every outbound request made by the code under test lands here, so the
 * tests can both script Google's answers and inspect exactly what was sent.
 */
class FakeGoogle {
  readonly requests: { url: string; body: string; headers: Headers }[] = [];
  tokenResponse: { status: number; body: unknown } = { status: 200, body: {} };
  sendStatusFor: (attempt: number) => number = () => 200;
  /** Runs while a send is in flight, to stage something happening in the middle of a batch. */
  duringSend: (attempt: number) => Promise<void> = () => Promise.resolve();
  #sends = 0;

  reset(): void {
    this.requests.length = 0;
    this.tokenResponse = { status: 200, body: {} };
    this.sendStatusFor = () => 200;
    this.duringSend = () => Promise.resolve();
    this.#sends = 0;
  }

  install(): void {
    const respond = (input: RequestInfo | URL, init?: RequestInit): Response => {
      const url = input instanceof Request ? input.url : input.toString();
      const sent = init?.body;
      const body =
        sent instanceof URLSearchParams ? sent.toString() : typeof sent === "string" ? sent : "";
      this.requests.push({ url, body, headers: new Headers(init?.headers) });

      if (url.includes("/token")) {
        return Response.json(this.tokenResponse.body, { status: this.tokenResponse.status });
      }
      if (url.includes("/revoke")) return new Response(null, { status: 200 });
      if (url.includes("/messages/send")) {
        const status = this.sendStatusFor(this.#sends++);
        return Response.json(status === 200 ? { id: "sent" } : { error: { message: "nope" } }, {
          status,
        });
      }
      return new Response(null, { status: 404 });
    };
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.includes("/messages/send")) await this.duringSend(this.#sends);
      return respond(input, init);
    });
  }

  grant(
    email = "organizer@gmail.com",
    scope = "openid email https://www.googleapis.com/auth/gmail.send",
  ): void {
    const claims = Buffer.from(JSON.stringify({ email, email_verified: true })).toString(
      "base64url",
    );
    this.tokenResponse = {
      status: 200,
      body: {
        access_token: "access-token",
        refresh_token: "refresh-token",
        scope,
        id_token: `header.${claims}.signature`,
      },
    };
  }

  sentMessages(): { to: string; subject: string; text: string }[] {
    return this.requests
      .filter((request) => request.url.includes("/messages/send"))
      .map((request) => {
        const { raw } = JSON.parse(request.body) as { raw: string };
        const mime = Buffer.from(raw, "base64url").toString("utf8");
        const header = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(mime)?.[1] ?? "";
        const textPart = mime
          .split("Content-Transfer-Encoding: base64\r\n\r\n")[1]
          ?.split("\r\n--")[0];
        return {
          to: header("To"),
          subject: header("Subject"),
          text: Buffer.from((textPart ?? "").replace(/\r\n/g, ""), "base64").toString("utf8"),
        };
      });
  }
}

const google = new FakeGoogle();

async function connect(exchange: Exchange, email?: string): Promise<void> {
  const start = await startGmailConnection(exchange.adminToken);
  const state = new URL(start.authorizationUrl).searchParams.get("state");
  google.grant(email);
  const outcome = await finishGmailConnection({
    code: "auth-code",
    state,
    error: null,
    flowCookie: start.flowCookie,
  });
  expect(outcome.status).toBe("connected");
}

beforeEach(() => {
  google.reset();
  google.install();
});

describe("connecting Gmail", () => {
  it("sends the organizer to Google with PKCE and the narrowest scopes", async () => {
    const exchange = await createExchange();

    const start = await startGmailConnection(exchange.adminToken);

    const url = new URL(start.authorizationUrl);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "test-client-id.apps.googleusercontent.com",
      redirect_uri: "https://grabbag.test/api/auth/gmail/callback",
      response_type: "code",
      scope: "openid email https://www.googleapis.com/auth/gmail.send",
      code_challenge_method: "S256",
      access_type: "offline",
    });
    expect(url.searchParams.get("state")).toMatch(/^[\w-]{32}$/);
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    // The cookie is opaque: neither the organizer token nor the verifier is readable in it.
    expect(start.flowCookie).not.toContain(exchange.adminToken);
    expect(start.flowLifetimeSeconds).toBe(600);
  });

  it("stores only a sealed refresh token", async () => {
    const exchange = await createExchange();

    await connect(exchange, "Organizer@Gmail.com");

    const credential = await db().gmailCredential.findFirstOrThrow();
    expect(credential.gmailAddress).toBe("organizer@gmail.com");
    expect(credential.refreshTokenCiphertext).toMatch(/^v2\./);
    expect(credential.refreshTokenCiphertext).not.toContain("refresh-token");
    expect((await organizerEvent(exchange.adminToken)).gmail).toEqual({
      state: "connected",
      address: "organizer@gmail.com",
    });

    const exchangeRequest = google.requests.find((request) => request.url.includes("/token"));
    const sent = new URLSearchParams(exchangeRequest?.body);
    expect(sent.get("grant_type")).toBe("authorization_code");
    expect(sent.get("code")).toBe("auth-code");
    expect(sent.get("code_verifier")).toMatch(/^[\w-]{43}$/);
  });

  it("rejects a callback whose state does not match the cookie", async () => {
    const exchange = await createExchange();
    const start = await startGmailConnection(exchange.adminToken);

    const outcome = await finishGmailConnection({
      code: "auth-code",
      state: "forged-state",
      error: null,
      flowCookie: start.flowCookie,
    });

    expect(outcome).toEqual({ status: "rejected", reason: "error" });
    expect(await db().gmailCredential.count()).toBe(0);
    expect(google.requests).toHaveLength(0);
  });

  it("rejects a callback with no cookie or a tampered one", async () => {
    const exchange = await createExchange();
    const start = await startGmailConnection(exchange.adminToken);
    const state = new URL(start.authorizationUrl).searchParams.get("state");

    for (const flowCookie of [undefined, "garbage", `${start.flowCookie}x`]) {
      const outcome = await finishGmailConnection({ code: "c", state, error: null, flowCookie });
      expect(outcome).toEqual({ status: "rejected", reason: "expired" });
    }
  });

  it("gives up politely when the flow took too long or was cancelled", async () => {
    const exchange = await createExchange();
    const start = await startGmailConnection(exchange.adminToken);
    const state = new URL(start.authorizationUrl).searchParams.get("state");

    const cancelled = await finishGmailConnection({
      code: null,
      state,
      error: "access_denied",
      flowCookie: start.flowCookie,
    });
    expect(cancelled).toEqual({
      status: "failed",
      adminToken: exchange.adminToken,
      reason: "cancelled",
    });

    vi.useFakeTimers({ now: Date.now() + 11 * 60 * 1000, toFake: ["Date"] });
    try {
      const late = await finishGmailConnection({
        code: "c",
        state,
        error: null,
        flowCookie: start.flowCookie,
      });
      expect(late).toMatchObject({ status: "failed", reason: "expired" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not connect if the permission to send was left unticked", async () => {
    const exchange = await createExchange();
    const start = await startGmailConnection(exchange.adminToken);
    google.grant("organizer@gmail.com", "openid email");

    const outcome = await finishGmailConnection({
      code: "c",
      state: new URL(start.authorizationUrl).searchParams.get("state"),
      error: null,
      flowCookie: start.flowCookie,
    });

    expect(outcome).toMatchObject({ status: "failed", reason: "permission-missing" });
    expect(await db().gmailCredential.count()).toBe(0);
  });

  it("disconnects locally and revokes at Google", async () => {
    const exchange = await createExchange();
    await connect(exchange);

    await disconnectGmail(exchange.adminToken);

    expect(await db().gmailCredential.count()).toBe(0);
    const revoke = google.requests.find((request) => request.url.includes("/revoke"));
    expect(new URLSearchParams(revoke?.body).get("token")).toBe("refresh-token");
    expect((await organizerEvent(exchange.adminToken)).gmail).toEqual({ state: "disconnected" });
  });
});

describe("sending invitations", () => {
  it("emails everyone who has not opened yet and records it", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await openMatch(token(exchange, "Cy"));
    await connect(exchange);

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    expect(summary).toEqual({ sent: 2, failed: [], notAttempted: 0, stoppedBecause: null });
    const messages = google.sentMessages();
    expect(messages.map((message) => message.to)).toEqual([
      '"Ada" <ada@example.com>',
      '"Ben" <ben@example.com>',
    ]);
    expect(messages[0]?.subject).toBe("Your match for Test Exchange is ready");
    expect(messages[0]?.text).toContain(`https://grabbag.test/reveal/${token(exchange, "Ada")}`);
    // An invitation never says who the recipient is.
    expect(messages[0]?.text).not.toMatch(/Ben|Cy/);

    const { participants } = await organizerEvent(exchange.adminToken);
    expect(participants.map((p) => [p.name, p.invitedVia])).toEqual([
      ["Ada", "EMAIL"],
      ["Ben", "EMAIL"],
      ["Cy", null],
    ]);
  });

  it("uses one access token for the whole batch", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    google.requests.length = 0;

    await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    expect(google.requests.filter((request) => request.url.includes("/token"))).toHaveLength(1);
    expect(google.requests.filter((request) => request.url.includes("/send"))).toHaveLength(3);
  });

  it("resends to one person on request, even after they opened", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await openMatch(token(exchange, "Cy"));
    await connect(exchange);

    const summary = await sendInviteEmails(exchange.adminToken, {
      participantId: id(exchange, "Cy"),
    });

    expect(summary.sent).toBe(1);
    expect(google.sentMessages().map((message) => message.to)).toEqual(['"Cy" <cy@example.com>']);
  });

  it("carries on past one bad address and reports it", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    google.sendStatusFor = (attempt) => (attempt === 1 ? 400 : 200);

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    expect(summary).toEqual({
      sent: 2,
      failed: [{ name: "Ben", reason: "Gmail wouldn't send to this address." }],
      notAttempted: 0,
      stoppedBecause: null,
    });
    const ben = (await organizerEvent(exchange.adminToken)).participants[1];
    expect(ben?.invitedAt).toBeNull();
  });

  it("can be repeated without emailing anyone twice", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    google.sendStatusFor = (attempt) => (attempt === 1 ? 500 : 200);

    const first = await sendInviteEmails(exchange.adminToken, "not-yet-sent");
    const second = await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    expect(first.failed).toEqual([
      { name: "Ben", reason: "Gmail is busy. Try again in a minute." },
    ]);
    expect(second).toEqual({ sent: 1, failed: [], notAttempted: 0, stoppedBecause: null });
    expect(google.sentMessages().map((message) => message.to)).toEqual([
      '"Ada" <ada@example.com>',
      '"Ben" <ben@example.com>',
      '"Cy" <cy@example.com>',
      '"Ben" <ben@example.com>',
    ]);
    await expectAppError(sendInviteEmails(exchange.adminToken, "not-yet-sent"), "invalid-input");
  });

  it("sends a reminder to everyone who has not opened, sent before or not", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    await sendInviteEmails(exchange.adminToken, "not-yet-sent");
    await openMatch(token(exchange, "Cy"));

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-opened");

    expect(summary.sent).toBe(2);
    expect(
      google
        .sentMessages()
        .slice(3)
        .map((message) => message.to),
    ).toEqual(['"Ada" <ada@example.com>', '"Ben" <ben@example.com>']);
  });

  it("counts the daily limit one email at a time, so a short batch costs only what it sent", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    const eventId = (await organizerEvent(exchange.adminToken)).id;
    // One email short of the day's allowance.
    await consumeRateLimit(RATE_LIMITS.inviteEmails, eventId, RATE_LIMITS.inviteEmails.limit - 1);

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    // It stops, and says how far it got instead of only that it stopped.
    expect(summary).toMatchObject({ sent: 1, failed: [], notAttempted: 2 });
    expect(summary.stoppedBecause).toContain("That's a lot in a short time");
    expect(google.sentMessages().map((message) => message.to)).toEqual(['"Ada" <ada@example.com>']);
    const { participants } = await organizerEvent(exchange.adminToken);
    expect(participants.map((p) => p.invitedVia)).toEqual(["EMAIL", null, null]);
  });

  it("runs one batch at a time for an exchange", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);

    // Two presses at once: a second tab, or an impatient organizer.
    const outcomes = await Promise.allSettled([
      sendInviteEmails(exchange.adminToken, "not-yet-sent"),
      sendInviteEmails(exchange.adminToken, "not-yet-sent"),
    ]);

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["fulfilled", "rejected"]);
    const refused = outcomes.find((outcome) => outcome.status === "rejected");
    expect(refused?.reason).toMatchObject({ code: "conflict" });
    expect(google.sentMessages()).toHaveLength(3);

    // The lease is handed back, so the next batch is not kept waiting.
    await openMatch(token(exchange, "Ada"));
    expect((await sendInviteEmails(exchange.adminToken, "not-yet-opened")).sent).toBe(2);
  });

  it("does not mistake a failure to save for a failure to send", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    // The database goes away just as the first email is on its way to Google.
    const outage = vi.spyOn(db(), "$transaction");
    google.duringSend = () => {
      outage.mockRejectedValue(new Error("connection lost"));
      return Promise.resolve();
    };

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-sent");
    outage.mockRestore();

    expect(summary).toMatchObject({ sent: 1, failed: [], notAttempted: 2 });
    expect(summary.stoppedBecause).toBe(
      "Ada was emailed, but that couldn't be saved, so sending stopped. They still show as not sent.",
    );
    expect(google.sentMessages()).toHaveLength(1);
  });

  it("stops and asks to reconnect when Google has revoked access", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    google.tokenResponse = { status: 400, body: { error: "invalid_grant" } };

    const error = await expectAppError(
      sendInviteEmails(exchange.adminToken, "not-yet-sent"),
      "email-unavailable",
    );

    expect(error.message).toContain("Connect it again");
    expect(google.sentMessages()).toEqual([]);
    expect((await organizerEvent(exchange.adminToken)).gmail).toEqual({
      state: "revoked",
      address: "organizer@gmail.com",
    });
  });

  it("stops, and leaves nobody marked as invited, if the draw is reset mid-batch", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee"]);
    await drawEvent(exchange.adminToken);
    await connect(exchange);
    // The reset lands while the second email is on its way to Google.
    google.duringSend = async (attempt) => {
      if (attempt === 1) await resetDraw(exchange.adminToken);
    };

    const summary = await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    // Ben's was already in flight and went; Cy's and Dee's were never attempted.
    expect(summary).toMatchObject({ sent: 2, failed: [], notAttempted: 2 });
    expect(summary.stoppedBecause).toContain("The draw was reset");
    expect(google.sentMessages()).toHaveLength(2);
    const event = await organizerEvent(exchange.adminToken);
    expect(event.drawnAt).toBeNull();
    expect(event.participants.map((p) => [p.invitedAt, p.invitedVia])).toEqual(
      Array.from({ length: 4 }, () => [null, null]),
    );
  });

  it("needs a draw, a connection and at least one address", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await expectAppError(sendInviteEmails(exchange.adminToken, "not-yet-sent"), "not-drawn");

    await drawEvent(exchange.adminToken);
    await expectAppError(
      sendInviteEmails(exchange.adminToken, "not-yet-sent"),
      "email-unavailable",
    );

    await db().participant.updateMany({ data: { email: null } });
    await expectAppError(sendInviteEmails(exchange.adminToken, "not-yet-sent"), "invalid-input");
  });

  it("re-seals a version 1 token the first time it is used", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    const event = await organizerEvent(exchange.adminToken);
    // Exactly what migration 0003 leaves behind for a connection made with version 1.
    const key = Buffer.from(process.env.OAUTH_TOKEN_ENCRYPTION_KEY ?? "", "base64");
    const iv = randomBytes(16);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = cipher.update("legacy-refresh", "utf8", "base64") + cipher.final("base64");
    await db().gmailCredential.create({
      data: {
        eventId: event.id,
        gmailAddress: "organizer@gmail.com",
        refreshTokenCiphertext: `v1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted}`,
      },
    });
    google.tokenResponse = { status: 200, body: { access_token: "fresh-access" } };

    await sendInviteEmails(exchange.adminToken, "not-yet-sent");

    const refresh = google.requests.find((request) => request.url.includes("/token"));
    expect(new URLSearchParams(refresh?.body).get("refresh_token")).toBe("legacy-refresh");
    expect((await db().gmailCredential.findFirstOrThrow()).refreshTokenCiphertext).toMatch(/^v2\./);
  });
});

describe("links the organizer passes along themselves", () => {
  it("are recorded with the most recent time", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    await markInvitedByLink(exchange.adminToken, id(exchange, "Ada"));
    const first = (await organizerEvent(exchange.adminToken)).participants[0];
    await new Promise((resolve) => setTimeout(resolve, 5));
    await markInvitedByLink(exchange.adminToken, id(exchange, "Ada"));
    const second = (await organizerEvent(exchange.adminToken)).participants[0];

    expect(first).toMatchObject({ invitedVia: "LINK" });
    expect(second?.invitedAt?.getTime()).toBeGreaterThan(first?.invitedAt?.getTime() ?? Infinity);
  });

  it("can be taken back, until the slip has been opened", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);
    const status = async (name: string) =>
      (await organizerEvent(exchange.adminToken)).participants.find((p) => p.name === name);

    await markInvitedByLink(exchange.adminToken, id(exchange, "Ada"));
    await clearInvitation(exchange.adminToken, id(exchange, "Ada"));
    expect(await status("Ada")).toMatchObject({ invitedAt: null, invitedVia: null });

    await markInvitedByLink(exchange.adminToken, id(exchange, "Ben"));
    await openMatch(token(exchange, "Ben"));
    await clearInvitation(exchange.adminToken, id(exchange, "Ben"));
    expect(await status("Ben")).toMatchObject({ invitedVia: "LINK" });

    // Somebody else's exchange is out of reach.
    const other = await createExchange();
    await drawEvent(other.adminToken);
    await markInvitedByLink(other.adminToken, id(other, "Ada"));
    await clearInvitation(exchange.adminToken, id(other, "Ada"));
    expect((await organizerEvent(other.adminToken)).participants[0]?.invitedVia).toBe("LINK");
  });

  it("cannot slip in beside a reset", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    for (let round = 0; round < 15; round++) {
      await Promise.all([
        resetDraw(exchange.adminToken),
        markInvitedByLink(exchange.adminToken, id(exchange, "Ada")),
      ]);
      expect((await organizerEvent(exchange.adminToken)).participants[0]?.invitedAt).toBeNull();
      await drawEvent(exchange.adminToken);
    }
  });

  it("are ignored before the draw", async () => {
    const exchange = await createExchange();

    await markInvitedByLink(exchange.adminToken, id(exchange, "Ada"));

    expect((await organizerEvent(exchange.adminToken)).participants[0]?.invitedAt).toBeNull();
  });
});

describe("the organizer's own link", () => {
  it("is emailed from their connected account, a few times an hour at most", async () => {
    const exchange = await createExchange();
    await connect(exchange);

    await sendOrganizerLinkEmail(exchange.adminToken, "me@example.com");

    const [message] = google.sentMessages();
    expect(message?.to).toBe("me@example.com");
    expect(message?.subject).toBe("Your organizer link for Test Exchange");
    expect(message?.text).toContain(`https://grabbag.test/admin/${exchange.adminToken}`);

    for (let attempt = 0; attempt < 4; attempt++) {
      await sendOrganizerLinkEmail(exchange.adminToken, "me@example.com");
    }
    await expectAppError(
      sendOrganizerLinkEmail(exchange.adminToken, "me@example.com"),
      "rate-limited",
    );
  });
});
