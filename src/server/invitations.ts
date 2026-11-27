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
import { enforceRateLimit, RATE_LIMITS } from "./rate-limit";

/**
 * Getting each participant their private link, and keeping track of who has been sent one.
 *
 * There are two routes. The organizer can pass links along themselves (copy, text, their own
 * mail app), which the app records when told. Or, with Gmail connected, the app sends the
 * invitations from the organizer's address.
 */

export interface InviteEmailSummary {
  readonly sent: number;
  /** People whose email could not be sent, with a reason fit to show. */
  readonly failed: readonly { readonly name: string; readonly reason: string }[];
}

/**
 * Emails invitations. With `participantIds` it sends to exactly those people (a resend);
 * without, to everyone with an email address who has not opened their match yet.
 */
export async function sendInviteEmails(
  adminToken: string,
  participantIds?: readonly string[],
): Promise<InviteEmailSummary> {
  const event = await db().event.findUnique({
    where: { adminToken },
    select: {
      id: true,
      name: true,
      eventDate: true,
      budget: true,
      drawnAt: true,
      participants: {
        where: {
          email: { not: null },
          ...(participantIds ? { id: { in: [...participantIds] } } : { revealedAt: null }),
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, email: true, accessToken: true },
      },
    },
  });
  if (!event) throw notFound("exchange");
  if (!event.drawnAt) {
    throw new AppError("not-drawn", "Draw names first, then send the invitations.");
  }
  if (event.participants.length === 0) {
    throw new AppError("invalid-input", "Nobody on the list has an email address to send to.");
  }

  await enforceRateLimit(RATE_LIMITS.inviteEmails, event.id, event.participants.length);
  const session = await openGmailSession(event.id);

  let sent = 0;
  const failed: { name: string; reason: string }[] = [];
  // One at a time: Gmail throttles bursts, and a family-sized list finishes in seconds anyway.
  for (const participant of event.participants) {
    if (!participant.email) continue;
    const context: InviteContext = {
      participantName: participant.name,
      eventName: event.name,
      eventDate: event.eventDate ? plainDateFromUtcDate(event.eventDate) : null,
      budget: event.budget,
      link: revealUrl(participant.accessToken),
    };
    try {
      await session.send(
        { address: participant.email, name: participant.name },
        renderInviteEmail(context),
      );
      if (!(await recordEmailInvitation(event.id, participant.id))) throw drawWasReset(sent);
      sent++;
    } catch (error) {
      // Losing Gmail access fails every remaining send too, so stop and report that instead.
      if (error instanceof AppError) throw error;
      log.error("invite.email.failed", error, { eventId: event.id, participantId: participant.id });
      failed.push({
        name: participant.name,
        reason:
          error instanceof GoogleApiError && error.retryable
            ? "Gmail is busy. Try again in a minute."
            : "Gmail wouldn't send to this address.",
      });
    }
  }

  log.info("invite.emails.sent", { eventId: event.id, sent, failed: failed.length });
  return { sent, failed };
}

/**
 * Marks one emailed invitation, unless the draw was reset while the email was going out.
 *
 * A batch takes seconds and a reset can land in the middle of it. Recording under the event lock
 * keeps the rule that nobody is "invited" before a draw; the caller stops the batch on `false`,
 * so at most the one email already in flight goes out after a reset.
 */
function recordEmailInvitation(eventId: string, participantId: string): Promise<boolean> {
  return withEventLock({ eventId }, async (tx, event) => {
    if (!event.drawnAt) return false;
    await tx.participant.updateMany({
      where: { id: participantId, eventId },
      data: { invitedAt: new Date(), invitedVia: "EMAIL" },
    });
    return true;
  });
}

function drawWasReset(sent: number): AppError {
  const alreadyOut =
    sent === 0 ? "" : sent === 1 ? " One email had gone out." : ` ${sent} emails had gone out.`;
  return new AppError(
    "not-drawn",
    `The draw was reset while invitations were being sent, so sending stopped.${alreadyOut} Draw names again, then send them to everyone.`,
  );
}

/**
 * Records that the organizer passed a participant's link along themselves. Does nothing if the
 * participant has already been invited, so the first invitation's time is kept.
 */
export async function markInvitedByLink(adminToken: string, participantId: string): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    if (!event.drawnAt) return;
    await tx.participant.updateMany({
      where: { id: participantId, eventId: event.id, invitedAt: null },
      data: { invitedAt: new Date(), invitedVia: "LINK" },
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
