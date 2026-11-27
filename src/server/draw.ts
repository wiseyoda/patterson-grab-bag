import "server-only";

import { drawNames, listViolations, type Pair } from "@/domain/assignment";
import { describeDrawProblem } from "@/domain/draw-problem";

import type { Tx } from "./db";
import { AppError } from "./errors";
import { withEventLock } from "./event-lock";
import { log } from "./logger";

/**
 * Drawing names, and undoing it.
 *
 * State machine for an exchange:
 *
 *   setup ──drawEvent──▶ drawn ──redrawEvent──▶ drawn
 *     ▲                    │
 *     └────resetDraw───────┘
 *
 * While drawn, every participant has a recipient. A redraw reshuffles only the people who have
 * not opened their match yet; opened matches are never changed underneath someone who has seen
 * them. A reset clears everything and reopens the roster.
 *
 * Nothing in this file returns who drew whom. The assignment goes straight from the algorithm
 * into the database.
 */

interface Roster {
  readonly participants: readonly {
    id: string;
    name: string;
    recipientId: string | null;
    revealedAt: Date | null;
  }[];
  readonly exclusions: readonly Pair[];
}

async function loadRoster(tx: Tx, eventId: string): Promise<Roster> {
  const [participants, exclusions] = await Promise.all([
    tx.participant.findMany({
      where: { eventId },
      orderBy: { id: "asc" },
      select: { id: true, name: true, recipientId: true, revealedAt: true },
    }),
    tx.exclusion.findMany({
      where: { eventId },
      select: { participantAId: true, participantBId: true },
    }),
  ]);
  return {
    participants,
    exclusions: exclusions.map((pair) => [pair.participantAId, pair.participantBId] as const),
  };
}

/**
 * Runs the algorithm and writes the result. `keep` holds the matches that must not change.
 * Returns how many people received a new match.
 */
async function drawAndSave(
  tx: Tx,
  eventId: string,
  roster: Roster,
  keep: ReadonlyMap<string, string>,
): Promise<number> {
  const ids = roster.participants.map((participant) => participant.id);
  const outcome = drawNames({ participants: ids, exclusions: roster.exclusions, keep });

  if (!outcome.ok) {
    const names = new Map(
      roster.participants.map((participant) => [participant.id, participant.name]),
    );
    throw new AppError(
      "draw-impossible",
      describeDrawProblem(outcome.problem, (id) => names.get(id) ?? "Someone"),
    );
  }

  // Belt and braces: never save an assignment that breaks a rule, whatever the algorithm says.
  const violations = listViolations(
    ids,
    outcome.assignment,
    roster.exclusions,
    new Set(keep.keys()),
  );
  if (violations.length > 0) {
    // The details name who gives to whom, so they stay out of the message and out of the logs.
    throw new Error(`Refusing to save a draw that breaks ${violations.length} rule(s)`);
  }

  const givers = ids.filter((id) => !keep.has(id));
  const recipients = givers.map((giver) => outcome.assignment.get(giver) ?? "");
  // `recipientId` is unique, so clear the old values before writing the new ones; otherwise two
  // people would briefly share a recipient and the constraint would reject the update.
  await tx.participant.updateMany({
    where: { eventId, id: { in: givers } },
    data: { recipientId: null },
  });
  // One statement for the whole draw, however many people are in it: a hundred separate updates
  // over a slow link could outlast the transaction.
  const written = await tx.$executeRaw`
    UPDATE "Participant" AS participant
    SET "recipientId" = drawn.recipient, "updatedAt" = now()
    FROM unnest(${givers}::uuid[], ${recipients}::uuid[]) AS drawn(giver, recipient)
    WHERE participant."id" = drawn.giver AND participant."eventId" = ${eventId}::uuid`;
  if (written !== givers.length) {
    throw new Error(`Expected to save ${givers.length} matches but saved ${written}`);
  }

  log.info("draw.saved", {
    eventId,
    participants: ids.length,
    kept: keep.size,
    strategy: outcome.strategy,
  });
  return givers.length;
}

/** The first draw. Freezes the roster. */
export async function drawEvent(adminToken: string): Promise<{ participants: number }> {
  return withEventLock({ adminToken }, async (tx, event) => {
    if (event.drawnAt) {
      throw new AppError("conflict", "Names have already been drawn for this exchange.");
    }
    const roster = await loadRoster(tx, event.id);
    const participants = await drawAndSave(tx, event.id, roster, new Map());
    await tx.event.update({ where: { id: event.id }, data: { drawnAt: new Date() } });
    return { participants };
  });
}

/** Draws again for everyone who has not opened their match. Opened matches stay as they are. */
export async function redrawEvent(adminToken: string): Promise<{ redrawn: number; kept: number }> {
  return withEventLock({ adminToken }, async (tx, event) => {
    if (!event.drawnAt) throw new AppError("not-drawn", "Names haven't been drawn yet.");

    const roster = await loadRoster(tx, event.id);
    const keep = new Map<string, string>();
    for (const participant of roster.participants) {
      if (participant.revealedAt && participant.recipientId) {
        keep.set(participant.id, participant.recipientId);
      }
    }

    const redrawn = await drawAndSave(tx, event.id, roster, keep);
    await tx.event.update({ where: { id: event.id }, data: { drawnAt: new Date() } });
    return { redrawn, kept: keep.size };
  });
}

/**
 * Throws the draw away: no matches, nobody invited, nothing opened, roster open again.
 * Private links keep working and show "names haven't been drawn yet" until the next draw.
 */
export async function resetDraw(adminToken: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    if (!event.drawnAt) throw new AppError("not-drawn", "Names haven't been drawn yet.");

    await tx.participant.updateMany({
      where: { eventId: event.id },
      data: { recipientId: null, invitedAt: null, invitedVia: null, revealedAt: null },
    });
    await tx.event.update({ where: { id: event.id }, data: { drawnAt: null } });
    log.info("draw.reset", { eventId: event.id });
  });
}
