import "server-only";

import { LIMITS } from "@/domain/limits";
import type { ParticipantDetails } from "@/domain/schemas";

import { generateToken } from "./crypto";
import type { Tx } from "./db";
import { AppError, notFound } from "./errors";
import { withEventLock, type LockedEvent } from "./event-lock";

/**
 * The roster: who is taking part.
 *
 * People can be added and removed until names are drawn. After that the roster is frozen,
 * because every participant is somebody's recipient; the organizer has to reset the draw first.
 * Fixing a typo or adding a missing email is always allowed.
 */

function assertRosterOpen(event: LockedEvent): void {
  if (event.drawnAt) {
    throw new AppError(
      "roster-frozen",
      "Names have already been drawn. Reset the draw to change who's taking part.",
    );
  }
}

async function namesInUse(tx: Tx, eventId: string, exceptId?: string): Promise<Set<string>> {
  const existing = await tx.participant.findMany({
    where: { eventId, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { name: true },
  });
  return new Set(existing.map((participant) => participant.name.toLowerCase()));
}

const duplicateName = (name: string): AppError =>
  new AppError(
    "conflict",
    `${name} is already on the list. Add a last name or an initial to tell two people apart.`,
  );

export async function addParticipant(
  adminToken: string,
  details: ParticipantDetails,
): Promise<{ id: string }> {
  return withEventLock({ adminToken }, async (tx, event) => {
    assertRosterOpen(event);
    const taken = await namesInUse(tx, event.id);
    if (taken.size >= LIMITS.participants) throw rosterFull();
    if (taken.has(details.name.toLowerCase())) throw duplicateName(details.name);

    return tx.participant.create({
      data: { ...details, eventId: event.id, accessToken: generateToken() },
      select: { id: true },
    });
  });
}

export interface ImportSummary {
  readonly added: number;
  /** Names left out because someone with that name is already on the list. */
  readonly alreadyListed: readonly string[];
}

/** Adds several people at once. Names already on the list are skipped, not duplicated. */
export async function addParticipants(
  adminToken: string,
  entries: readonly ParticipantDetails[],
): Promise<ImportSummary> {
  return withEventLock({ adminToken }, async (tx, event) => {
    assertRosterOpen(event);
    const taken = await namesInUse(tx, event.id);
    const fresh: ParticipantDetails[] = [];
    const alreadyListed: string[] = [];

    for (const entry of entries) {
      const key = entry.name.toLowerCase();
      if (taken.has(key)) {
        alreadyListed.push(entry.name);
      } else {
        taken.add(key);
        fresh.push(entry);
      }
    }
    if (taken.size > LIMITS.participants) throw rosterFull();

    await tx.participant.createMany({
      data: fresh.map((entry) => ({ ...entry, eventId: event.id, accessToken: generateToken() })),
    });
    return { added: fresh.length, alreadyListed };
  });
}

export async function updateParticipant(
  adminToken: string,
  participantId: string,
  details: ParticipantDetails,
): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    const current = await tx.participant.findFirst({
      where: { id: participantId, eventId: event.id },
      select: { name: true },
    });
    if (!current) throw notFound("person");

    // Only a new name has to be free. Exchanges from version 1 can hold two names that differ
    // only by case, and correcting one person's email must not trip over the other.
    if (current.name.toLowerCase() !== details.name.toLowerCase()) {
      const taken = await namesInUse(tx, event.id, participantId);
      if (taken.has(details.name.toLowerCase())) throw duplicateName(details.name);
    }

    await tx.participant.update({ where: { id: participantId }, data: details });
  });
}

export async function removeParticipant(adminToken: string, participantId: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    assertRosterOpen(event);
    // Exclusions that mention this participant go with them (ON DELETE CASCADE).
    const { count } = await tx.participant.deleteMany({
      where: { id: participantId, eventId: event.id },
    });
    if (count === 0) throw notFound("person");
  });
}

function rosterFull(): AppError {
  return new AppError("limit-reached", `An exchange can have up to ${LIMITS.participants} people.`);
}
