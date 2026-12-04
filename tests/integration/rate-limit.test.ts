import { describe, expect, it } from "vitest";

import { db } from "@/server/db";
import { consumeRateLimit, enforceRateLimit, type RateLimitRule } from "@/server/rate-limit";

import { expectAppError } from "./helpers";

const rule: RateLimitRule = { scope: "test", limit: 3, windowSeconds: 60 };

describe("rate limiting", () => {
  it("allows up to the limit, then refuses until the window ends", async () => {
    const decisions = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      decisions.push((await consumeRateLimit(rule, "203.0.113.7")).allowed);
    }

    expect(decisions).toEqual([true, true, true, false, false]);
    const decision = await consumeRateLimit(rule, "203.0.113.7");
    expect(decision.retryAfterSeconds).toBeGreaterThan(0);
    expect(decision.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("counts each subject and each scope separately", async () => {
    for (let attempt = 0; attempt < 3; attempt++) await consumeRateLimit(rule, "alice");

    expect((await consumeRateLimit(rule, "alice")).allowed).toBe(false);
    expect((await consumeRateLimit(rule, "bob")).allowed).toBe(true);
    expect((await consumeRateLimit({ ...rule, scope: "other" }, "alice")).allowed).toBe(true);
  });

  it("starts over when the window has passed", async () => {
    for (let attempt = 0; attempt < 4; attempt++) await consumeRateLimit(rule, "alice");
    await db().$executeRaw`UPDATE "RateLimitBucket" SET "expiresAt" = now() - interval '1 second'`;

    expect((await consumeRateLimit(rule, "alice")).allowed).toBe(true);
    expect((await db().rateLimitBucket.findFirstOrThrow()).count).toBe(1);
  });

  it("does not lose counts under concurrency", async () => {
    const generous: RateLimitRule = { scope: "burst", limit: 1_000, windowSeconds: 60 };

    await Promise.all(Array.from({ length: 25 }, () => consumeRateLimit(generous, "alice")));

    expect((await db().rateLimitBucket.findFirstOrThrow()).count).toBe(25);
  });

  it("charges a batch in one go", async () => {
    expect((await consumeRateLimit(rule, "batch", 3)).allowed).toBe(true);
    expect((await consumeRateLimit(rule, "batch", 1)).allowed).toBe(false);
  });

  it("stores a hash of the subject, not the subject", async () => {
    await consumeRateLimit(rule, "203.0.113.7");

    const bucket = await db().rateLimitBucket.findFirstOrThrow();
    expect(bucket.key).toMatch(/^test:[0-9a-f]{32}$/);
    expect(bucket.key).not.toContain("203.0.113.7");
  });

  it("turns a refusal into a message for the person", async () => {
    for (let attempt = 0; attempt < 3; attempt++) await enforceRateLimit(rule, "alice");

    const error = await expectAppError(enforceRateLimit(rule, "alice"), "rate-limited");
    expect(error.message).toBe("That's a lot in a short time. Please try again in a minute.");
  });
});
