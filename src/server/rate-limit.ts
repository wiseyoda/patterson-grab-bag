import "server-only";

import { headers } from "next/headers";

import { sha256Hex } from "./crypto";
import { db } from "./db";
import { AppError } from "./errors";

/**
 * Fixed-window rate limiting backed by Postgres.
 *
 * Serverless instances share nothing in memory, so the counters live in the database the app
 * already has. Each check is a single atomic upsert: no read-then-write race, and no extra
 * infrastructure to run. Precision at window edges is not a goal; stopping runaway abuse is.
 */

export interface RateLimitRule {
  /** Names the thing being limited, e.g. "create-event". */
  readonly scope: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export const RATE_LIMITS = {
  /** New exchanges per client address. */
  createEvent: { scope: "create-event", limit: 10, windowSeconds: 60 * 60 },
  /** Invitation emails per exchange. Comfortably above 100 people invited twice. */
  inviteEmails: { scope: "invite-emails", limit: 250, windowSeconds: 24 * 60 * 60 },
  /** "Email me my organizer link" per exchange. */
  organizerLinkEmail: { scope: "organizer-link-email", limit: 5, windowSeconds: 60 * 60 },
  /**
   * One batch of invitations per exchange at a time, held as a lease for the longest a request
   * can live. Two batches side by side would each email the same people.
   */
  inviteBatch: { scope: "invite-batch", limit: 1, windowSeconds: 150 },
  /** Wishlist saves per participant: generous for editing, useless for hammering. */
  wishlist: { scope: "wishlist", limit: 60, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export interface RateLimitDecision {
  readonly allowed: boolean;
  /** Seconds until the current window ends. */
  readonly retryAfterSeconds: number;
}

function bucketKey(rule: RateLimitRule, subject: string): string {
  return `${rule.scope}:${sha256Hex(`${rule.scope}:${subject}`).slice(0, 32)}`;
}

/**
 * Counts `cost` uses against `subject` (an IP address, an event id) and reports whether the
 * limit still holds. The subject is stored only as a hash, and rows expire with their window.
 */
export async function consumeRateLimit(
  rule: RateLimitRule,
  subject: string,
  cost = 1,
): Promise<RateLimitDecision> {
  const key = bucketKey(rule, subject);

  const rows = await db().$queryRaw<{ count: number; retryAfterSeconds: number }[]>`
    INSERT INTO "RateLimitBucket" AS bucket ("key", "windowStart", "count", "expiresAt")
    VALUES (${key}, now(), ${cost}, now() + make_interval(secs => ${rule.windowSeconds}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN bucket."expiresAt" <= now() THEN ${cost} ELSE bucket."count" + ${cost} END,
      "windowStart" = CASE WHEN bucket."expiresAt" <= now() THEN now() ELSE bucket."windowStart" END,
      "expiresAt" = CASE
        WHEN bucket."expiresAt" <= now() THEN now() + make_interval(secs => ${rule.windowSeconds})
        ELSE bucket."expiresAt"
      END
    RETURNING
      "count",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - now()))))::int AS "retryAfterSeconds"
  `;

  // Housekeeping: occasionally sweep expired windows so the table stays tiny.
  if (Math.random() < 0.02) {
    await db().$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" <= now()`;
  }

  const row = rows[0];
  if (!row) throw new Error("Rate limit upsert returned no row");
  return { allowed: row.count <= rule.limit, retryAfterSeconds: row.retryAfterSeconds };
}

/**
 * Forgets what has been counted against `subject`. This is what turns a rule with a limit of one
 * into a lease: take it with `consumeRateLimit`, give it back here when the work is done, and if
 * the process dies in between the lease simply runs out with its window.
 */
export async function releaseRateLimit(rule: RateLimitRule, subject: string): Promise<void> {
  await db().rateLimitBucket.deleteMany({ where: { key: bucketKey(rule, subject) } });
}

/** Like `consumeRateLimit`, but throws a user-facing error when the limit is exceeded. */
export async function enforceRateLimit(
  rule: RateLimitRule,
  subject: string,
  cost = 1,
): Promise<void> {
  const decision = await consumeRateLimit(rule, subject, cost);
  if (!decision.allowed) {
    throw new AppError(
      "rate-limited",
      `That's a lot in a short time. Please try again ${describeWait(decision.retryAfterSeconds)}.`,
    );
  }
}

function describeWait(seconds: number): string {
  if (seconds < 90) return "in a minute";
  if (seconds < 60 * 90) return `in about ${Math.ceil(seconds / 60)} minutes`;
  return `in about ${Math.ceil(seconds / 3600)} hours`;
}

/**
 * The caller's address for per-client limits. On Vercel (and any sane reverse proxy) the
 * platform overwrites `X-Forwarded-For`, so the first entry is trustworthy. Deployed without a
 * proxy the header is client-controlled, and this limit is only as good as that.
 */
export async function clientAddress(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() ?? "unknown";
}
