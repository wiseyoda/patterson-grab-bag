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

/** Who a batch of invitation emails goes to. Always limited to people with an email address. */
export type InviteAudience =
  /** Everyone who has not been sent their link yet. Safe to repeat: nobody is emailed twice. */
  | "not-yet-sent"
  /** Everyone who has not opened their slip, sent before or not: a reminder. */
  | "not-yet-opened"
  /** One person, whatever their status. */
  | { readonly participantId: string };

export interface InviteEmailSummary {
  readonly sent: number;
  /** People whose email could not be sent, with a reason fit to show. */
  readonly failed: readonly { readonly name: string; readonly reason: string }[];
  /** People the batch ran out of time for. Sending to "not-yet-sent" again picks them up. */
  readonly notAttempted: number;
}

/**
 * How long a batch keeps starting new sends. A request has two minutes in all (`maxDuration` on
 * the organizer page) and a single send is given up on after twenty seconds, so stopping here
 * always leaves room to finish the email in flight and answer.
 */
const BATCH_TIME_BUDGET_MS = 90_000;

/** Emails invitations from the organizer's connected Gmail account. */
export async function sendInviteEmails(
  adminToken: string,
  audience: InviteAudience,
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
        where: { email: { not: null }, ...audienceFilter(audience) },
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
    throw new AppError("invalid-input", "There's nobody left to email.");
  }

  const session = await openGmailSession(event.id);
  const startedAt = Date.now();

  let sent = 0;
  const failed: { name: string; reason: string }[] = [];
  // One at a time: Gmail throttles bursts, and a family-sized list finishes in seconds anyway.
  for (const participant of event.participants) {
    if (!participant.email) continue;
    if (Date.now() - startedAt > BATCH_TIME_BUDGET_MS) break;

    // Charged per email, as it goes: a batch that stops early has only spent what it sent.
    await enforceRateLimit(RATE_LIMITS.inviteEmails, event.id);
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
      if (!(await recordInvitation(event.id, participant.id))) throw drawWasReset(sent);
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

  const notAttempted = event.participants.length - sent - failed.length;
  log.info("invite.emails.sent", { eventId: event.id, sent, failed: failed.length, notAttempted });
  return { sent, failed, notAttempted };
}

function audienceFilter(audience: InviteAudience) {
  if (audience === "not-yet-sent") return { invitedAt: null, revealedAt: null };
  if (audience === "not-yet-opened") return { revealedAt: null };
  return { id: audience.participantId };
}

/**
 * Marks one emailed invitation, unless the draw was reset while the email was going out.
 *
 * A batch takes seconds and a reset can land in the middle of it. Recording under the event lock
 * keeps the rule that nobody is "invited" before a draw; the caller stops the batch on `false`,
 * so at most the one email already in flight goes out after a reset.
 */
function recordInvitation(eventId: string, participantId: string): Promise<boolean> {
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
