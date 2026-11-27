import { afterAll, beforeEach, vi } from "vitest";

import { databaseUrl } from "./database";

// Configuration for the code under test. Set before any server module reads the environment.
process.env.DATABASE_URL = databaseUrl("grab_bag_test");
process.env.APP_URL = "https://grabbag.test";
process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
process.env.OAUTH_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");

const { db } = await import("@/server/db");

beforeEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Quiet the structured logger; tests assert on behavior, not log lines.
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  await db().$executeRaw`
    TRUNCATE "Event", "Participant", "Exclusion", "GmailCredential", "RateLimitBucket" CASCADE`;
});

afterAll(async () => {
  await db().$disconnect();
});
