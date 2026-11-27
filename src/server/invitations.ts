import "server-only";

import type { InviteContext } from "@/domain/invite-message";
import { plainDateFromUtcDate } from "@/domain/plain-date";

import { adminUrl, revealUrl } from "./app-url";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { withEventLock } from "./event-lock";
import { openGmailSession } from "./gmail/connection";
import { GoogleApiError } from "./gmail/google";
import { renderInviteEmail, renderOrganizerLinkEmail } from "./gmail/templates";
import { log } from "./logger";
import { consumeRateLimit, enforceRateLimit, RATE_LIMITS, releaseRateLimit } from "./rate-limit";

/**
 * Getting each participant their private link, and keeping track of who has been sent one.
 *
 * There are two routes. The organizer can pass links along themselves (copy, text, their own
 * mail app), which the app records when told. Or, with Gmail connected, the app sends the
 * invitations from the organizer's address.
 */

/** Who a batch of invitation emails goes to. Always limited to people with an email address. */
export type InviteAudience =
  /**
   * Everyone who has not been sent their link yet. Built to be repeated: each email is recorded
   * as it goes, so a second run sends only what the first did not get to.
   */
  | "not-yet-sent"
  /** Everyone who has not opened their slip, sent before or not: a reminder. */
  | "not-yet-opened"
  /** One person, whatever their status. */
  | { readonly participantId: string };

export interface InviteEmailSummary {
  readonly sent: number;
  /** People whose email could not be sent, with a reason fit to show. */
  readonly failed: readonly { readonly name: string; readonly reason: string }[];
  /** People the batch did not get to, because it stopped early. */
  readonly notAttempted: number;
  /** Why the batch stopped early, in words fit to show, or `null` if it ran to the end. */
  readonly stoppedBecause: string | null;
}

/**
 * How long a batch keeps starting new sends, measured from the start of the request. A request
 * has 120 seconds (`maxDuration` on the organizer page). The last send to start may take 20, and
 * recording it up to 50 (two attempts, each of which may wait 10 for the event lock and run for
 * 15): 45 + 20 + 50 leaves the request five seconds to answer in the very worst case.
 */
const BATCH_TIME_BUDGET_MS = 45_000;

/** Emails invitations from the organizer's connected Gmail account. */
export async function sendInviteEmails(
  adminToken: string,
  audience: InviteAudience,
): Promise<InviteEmailSummary> {
  const startedAt = Date.now();
  const event = await db().event.findUnique({
    where: { adminToken },
    select: { id: true, name: true, eventDate: true, budget: true, drawnAt: true },
  });
  if (!event) throw notFound("exchange");
  if (!event.drawnAt) {
    throw new AppError("not-drawn", "Draw names first, then send the invitations.");
  }
  if (typeof audience === "object") return sendBatch(event, audience, startedAt);

  // One batch per exchange at a time. Two running side by side (a second tab, an impatient
  // second press) would read the same list and email everyone on it twice.
  const lease = await consumeRateLimit(RATE_LIMITS.inviteBatch, event.id);
  if (!lease.allowed) {
    throw new AppError(
      "conflict",
      "Invitations are already being sent for this exchange. Give it a minute, then check who's left.",
    );
  }
  try {
    return await sendBatch(event, audience, startedAt);
  } finally {
    await releaseRateLimit(RATE_LIMITS.inviteBatch, event.id);
  }
}

interface EventToInvite {
  readonly id: string;
  readonly name: string;
  readonly eventDate: Date | null;
  readonly budget: string | null;
}

async function sendBatch(
  event: EventToInvite,
  audience: InviteAudience,
  startedAt: number,
): Promise<InviteEmailSummary> {
  // Read after the lease is held, so this list already reflects any batch that came before.
  const recipients = await db().participant.findMany({
    where: { eventId: event.id, email: { not: null }, ...audienceFilter(audience) },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, accessToken: true },
  });
  if (recipients.length === 0) {
    throw new AppError("invalid-input", "There's nobody left to email.");
  }

  const session = await openGmailSession(event.id);

  let sent = 0;
  const failed: { name: string; reason: string }[] = [];
  let stoppedBecause: string | null = null;

  // One at a time: Gmail throttles bursts, and a family-sized list finishes in seconds anyway.
  for (const participant of recipients) {
    if (!participant.email) continue;
    if (Date.now() - startedAt > BATCH_TIME_BUDGET_MS) {
      stoppedBecause = "Gmail was slow, so sending stopped before the request ran out of time.";
      break;
    }

    try {
      // Charged per email, as it goes: a batch that stops early has only spent what it sent.
      await enforceRateLimit(RATE_LIMITS.inviteEmails, event.id);
      await session.send(
        { address: participant.email, name: participant.name },
        renderInviteEmail({
          participantName: participant.name,
          eventName: event.name,
          eventDate: event.eventDate ? plainDateFromUtcDate(event.eventDate) : null,
          budget: event.budget,
          link: revealUrl(participant.accessToken),
        } satisfies InviteContext),
      );
    } catch (error) {
      if (error instanceof AppError) {
        // The daily limit, or Gmail access withdrawn: every remaining send would fail the same
        // way. If nothing has gone out there is nothing to summarize, so just say why.
        if (sent === 0 && failed.length === 0) throw error;
        stoppedBecause = error.message;
        break;
      }
      log.error("invite.email.failed", error, { eventId: event.id, participantId: participant.id });
      failed.push({
        name: participant.name,
        reason:
          error instanceof GoogleApiError && error.retryable
            ? "Gmail is busy. Try again in a minute."
            : "Gmail wouldn't send to this address.",
      });
      continue;
    }

    // The email has gone, whatever happens next: it counts as sent from here on.
    sent++;
    const recorded = await recordInvitation(event.id, participant.id);
    if (recorded === "exchange-deleted") {
      stoppedBecause = "The exchange was deleted while invitations were being sent.";
      break;
    }
    if (recorded === "draw-was-reset") {
      stoppedBecause =
        "The draw was reset while invitations were being sent, so sending stopped. Draw names again, then send them to everyone.";
      break;
    }
    if (recorded === "not-saved") {
      stoppedBecause = `${participant.name} was emailed, but that couldn't be saved, so sending stopped. They still show as not sent.`;
      break;
    }
  }

  const notAttempted = recipients.length - sent - failed.length;
  log.info("invite.emails.sent", {
    eventId: event.id,
    sent,
    failed: failed.length,
    notAttempted,
    stoppedEarly: stoppedBecause !== null,
  });
  return { sent, failed, notAttempted, stoppedBecause };
}

function audienceFilter(audience: InviteAudience) {
  if (audience === "not-yet-sent") return { invitedAt: null, revealedAt: null };
  if (audience === "not-yet-opened") return { revealedAt: null };
  return { id: audience.participantId };
}

/**
 * Marks one emailed invitation as sent.
 *
 * A batch takes seconds and a reset can land in the middle of it. Recording under the event lock
 * keeps the rule that nobody is "invited" before a draw: after a reset the mark is not made and
 * the caller stops, so at most the one email already in flight goes out.
 *
 * The email has left by the time this runs, so a failure to save must not be mistaken for a
 * failure to send. It is tried twice, then reported as its own outcome.
 */
async function recordInvitation(
  eventId: string,
  participantId: string,
): Promise<"recorded" | "draw-was-reset" | "exchange-deleted" | "not-saved"> {
  for (const attempt of [1, 2]) {
    try {
      return await withEventLock({ eventId }, async (tx, event) => {
        if (!event.drawnAt) return "draw-was-reset";
        await tx.participant.updateMany({
          where: { id: participantId, eventId },
          data: { invitedAt: new Date(), invitedVia: "EMAIL" },
        });
        return "recorded";
      });
    } catch (error) {
      // The only expected failure here is the lock finding no exchange: deleted mid-batch.
      if (error instanceof AppError) return "exchange-deleted";
      log.error("invite.record.failed", error, { eventId, participantId, attempt });
    }
  }
  return "not-saved";
}

/**
 * Records that the organizer passed a participant's link along themselves: copied it, texted
 * it, shared it. Ignored before a draw, when there is nothing for a link to show.
 */
export async function markInvitedByLink(adminToken: string, participantId: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    if (!event.drawnAt) return;
    await tx.participant.updateMany({
      where: { id: participantId, eventId: event.id },
      data: { invitedAt: new Date(), invitedVia: "LINK" },
    });
  });
}

/**
 * Takes back "sent" for someone who has not opened their slip. The app can only know that the
 * organizer reached for a way of sending, not that the message went: this is how they say it
 * did not.
 */
export async function clearInvitation(adminToken: string, participantId: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    await tx.participant.updateMany({
      where: { id: participantId, eventId: event.id, revealedAt: null },
      data: { invitedAt: null, invitedVia: null },
    });
  });
}

/** Emails the organizer their own link, from their connected Gmail account. */
export async function sendOrganizerLinkEmail(adminToken: string, to: string): Promise<void> {
  const event = await db().event.findUnique({
    where: { adminToken },
    select: { id: true, name: true },
  });
  if (!event) throw notFound("exchange");

  await enforceRateLimit(RATE_LIMITS.organizerLinkEmail, event.id);
  const session = await openGmailSession(event.id);
  try {
    await session.send(
      { address: to },
      renderOrganizerLinkEmail({ eventName: event.name, adminUrl: adminUrl(adminToken) }),
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    log.error("organizer-link.email.failed", error, { eventId: event.id });
    throw new AppError("email-failed", "Gmail couldn't send that email. Try again in a minute.", {
      cause: error,
    });
  }
}
