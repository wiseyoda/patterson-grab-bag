import "server-only";

import { plainDateFromUtcDate, type PlainDate } from "@/domain/plain-date";

import { db } from "./db";
import { AppError, notFound } from "./errors";
import { withEventLock } from "./event-lock";
import { log } from "./logger";
import { enforceRateLimit, RATE_LIMITS } from "./rate-limit";

/**
 * The participant's side: their private page, opening their match, and their wishlist.
 */

/** What a participant's page shows before they open their match. No recipient in here. */
export interface ParticipantView {
  readonly name: string;
  readonly wishlist: string | null;
  /** When this participant first opened their match, if they have. */
  readonly revealedAt: Date | null;
  readonly event: {
    readonly name: string;
    readonly eventDate: PlainDate | null;
    readonly budget: string | null;
    readonly rules: string | null;
    readonly isDrawn: boolean;
    readonly participantCount: number;
  };
}

/**
 * Loading the page does not reveal or record anything. Link previews in messaging apps and mail
 * scanners fetch URLs on their own, and they must neither see the match nor mark it as opened.
 */
export async function getParticipantView(accessToken: string): Promise<ParticipantView | null> {
  const participant = await db().participant.findUnique({
    where: { accessToken },
    select: {
      name: true,
      wishlist: true,
      revealedAt: true,
      event: {
        select: {
          name: true,
          eventDate: true,
          budget: true,
          rules: true,
          drawnAt: true,
          _count: { select: { participants: true } },
        },
      },
    },
  });
  if (!participant) return null;

  const { event } = participant;
  return {
    name: participant.name,
    wishlist: participant.wishlist,
    revealedAt: participant.revealedAt,
    event: {
      name: event.name,
      eventDate: event.eventDate ? plainDateFromUtcDate(event.eventDate) : null,
      budget: event.budget,
      rules: event.rules,
      isDrawn: event.drawnAt !== null,
      participantCount: event._count.participants,
    },
  };
}

export interface Match {
  readonly recipientName: string;
  /** The recipient's own gift hints, as they stand right now. */
  readonly recipientWishlist: string | null;
  /** True the first time this participant opens their match. */
  readonly firstTime: boolean;
}

/**
 * Opens a participant's match: an explicit action, triggered by a tap, never by a page load.
 *
 * The first opening is recorded, and from then on a redraw leaves this match alone. That is
 * why this takes the event lock: a redraw running at the same moment either finishes first (and
 * this returns the new match) or waits (and sees this one as opened).
 */
export async function openMatch(accessToken: string): Promise<Match> {
  const participant = await db().participant.findUnique({
    where: { accessToken },
    select: { id: true, eventId: true },
  });
  if (!participant) throw notFound("link");

  return withEventLock({ eventId: participant.eventId }, async (tx, event) => {
    const current = await tx.participant.findUnique({
      where: { id: participant.id },
      select: {
        revealedAt: true,
        recipient: { select: { name: true, wishlist: true } },
      },
    });
    if (!event.drawnAt || !current?.recipient) {
      throw new AppError("not-drawn", "Names haven't been drawn yet. Check back soon.");
    }

    const firstTime = current.revealedAt === null;
    if (firstTime) {
      await tx.participant.update({
        where: { id: participant.id },
        data: { revealedAt: new Date() },
      });
      log.info("match.opened", { eventId: event.id, participantId: participant.id });
    }

    return {
      recipientName: current.recipient.name,
      recipientWishlist: current.recipient.wishlist,
      firstTime,
    };
  });
}

/** Saves the participant's own gift hints. Only the person who drew them will see these. */
export async function saveWishlist(accessToken: string, wishlist: string | null): Promise<void> {
  const participant = await db().participant.findUnique({
    where: { accessToken },
    select: { id: true },
  });
  if (!participant) throw notFound("link");

  // Counted per participant, and only once the link is known to be real: a made-up token costs
  // one indexed lookup and leaves nothing behind.
  await enforceRateLimit(RATE_LIMITS.wishlist, participant.id);
  await db().participant.update({ where: { id: participant.id }, data: { wishlist } });
}
