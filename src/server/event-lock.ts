import "server-only";

import { db, type Tx } from "./db";
import { notFound } from "./errors";

/** The event as seen from inside its lock. */
export interface LockedEvent {
  readonly id: string;
  readonly name: string;
  readonly drawnAt: Date | null;
}

/**
 * Runs `work` in a transaction that holds a row lock on one event.
 *
 * Every change to an exchange (roster edits, exclusions, the draw, opening a match) goes through
 * here, so those operations are serialized per event. That is what makes the invariants simple
 * to keep: a participant cannot be added half-way through a draw, a double-clicked "Draw names"
 * runs once, and a match cannot be opened in the middle of a redraw that would have changed it.
 * Different events never wait on each other.
 */
export async function withEventLock<T>(
  target: { readonly adminToken: string } | { readonly eventId: string },
  work: (tx: Tx, event: LockedEvent) => Promise<T>,
): Promise<T> {
  return db().$transaction(
    async (tx) => {
      const rows =
        "adminToken" in target
          ? await tx.$queryRaw<LockedEvent[]>`
            SELECT "id"::text, "name", "drawnAt" FROM "Event"
            WHERE "adminToken" = ${target.adminToken} FOR UPDATE`
          : await tx.$queryRaw<LockedEvent[]>`
            SELECT "id"::text, "name", "drawnAt" FROM "Event"
            WHERE "id" = ${target.eventId}::uuid FOR UPDATE`;

      const event = rows[0];
      if (!event) throw notFound("exchange");
      return work(tx, event);
    },
    // Generous limits: a request may queue behind another change to the same exchange, and the
    // database may be a network hop away. Prisma's defaults (2s to start, 5s to finish) are tight.
    { maxWait: 10_000, timeout: 15_000 },
  );
}
