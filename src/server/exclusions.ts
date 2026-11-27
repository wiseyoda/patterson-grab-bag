import "server-only";

import { isUniqueViolation } from "./db";
import { AppError, notFound } from "./errors";
import { withEventLock } from "./event-lock";

/**
 * Exclusions: pairs of people who must not draw each other (partners, housemates, last year's
 * match). They shape the draw, so like the roster they can only change before names are drawn.
 */

const frozen = (): AppError =>
  new AppError(
    "roster-frozen",
    "Names have already been drawn. Reset the draw to change who's kept apart.",
  );

export async function addExclusion(
  adminToken: string,
  firstParticipantId: string,
  secondParticipantId: string,
): Promise<void> {
  if (firstParticipantId === secondParticipantId) {
    throw new AppError("invalid-input", "Pick two different people.");
  }
  // Stored once per pair, smaller id first, so (A, B) and (B, A) are the same row.
  const [participantAId, participantBId] = [firstParticipantId, secondParticipantId].sort();
  if (!participantAId || !participantBId) throw new AppError("invalid-input", "Pick two people.");

  await withEventLock({ adminToken }, async (tx, event) => {
    if (event.drawnAt) throw frozen();

    const members = await tx.participant.count({
      where: { eventId: event.id, id: { in: [participantAId, participantBId] } },
    });
    if (members !== 2) throw notFound("person");

    try {
      await tx.exclusion.create({ data: { eventId: event.id, participantAId, participantBId } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError("conflict", "Those two are already kept apart.");
      }
      throw error;
    }
  });
}

export async function removeExclusion(adminToken: string, exclusionId: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    if (event.drawnAt) throw frozen();
    const { count } = await tx.exclusion.deleteMany({
      where: { id: exclusionId, eventId: event.id },
    });
    if (count === 0) throw notFound("exclusion");
  });
}
