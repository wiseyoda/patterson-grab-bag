import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { Prisma, PrismaClient } from "@/generated/prisma/client";

import { env } from "./env";

/**
 * The database client.
 *
 * One instance per server process. In development Next.js reloads modules on every edit, which
 * would otherwise open a new connection pool each time, so the instance is parked on
 * `globalThis` and reused.
 */
const globalForPrisma = globalThis as typeof globalThis & { __grabBagPrisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: env().DATABASE_URL,
    // Serverless functions handle one request at a time; a small pool per instance keeps the
    // total connection count low when many instances are warm.
    max: 5,
  });
  return new PrismaClient({ adapter });
}

export function db(): PrismaClient {
  globalForPrisma.__grabBagPrisma ??= createClient();
  return globalForPrisma.__grabBagPrisma;
}

/** A client bound to an open transaction. Service functions accept this to compose atomically. */
export type Tx = Prisma.TransactionClient;

/** True for a unique-constraint violation, optionally on a specific field. */
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }
  if (field === undefined) return true;
  return JSON.stringify(error.meta ?? {}).includes(field);
}
