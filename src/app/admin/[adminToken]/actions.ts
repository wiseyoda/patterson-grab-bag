"use server";

import type { Route } from "next";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { LIMITS } from "@/domain/limits";
import { parseRoster, type RosterNotice } from "@/domain/roster-import";
import {
  eventDetailsSchema,
  participantDetailsSchema,
  requiredEmailSchema,
  uuidSchema,
  type ParticipantDetails,
} from "@/domain/schemas";
import type { ActionResult, FormState } from "@/lib/action-result";
import { parseToken, runAction, runFormAction } from "@/server/action";
import { drawEvent, redrawEvent, resetDraw } from "@/server/draw";
import { AppError, notFound } from "@/server/errors";
import { deleteEvent, updateEvent } from "@/server/events";
import { addExclusion, removeExclusion } from "@/server/exclusions";
import { disconnectGmail, startGmailConnection } from "@/server/gmail/connection";
import { flowCookie } from "@/server/gmail/flow-cookie";
import {
  clearInvitation,
  markInvitedByLink,
  sendInviteEmails,
  sendOrganizerLinkEmail,
  type InviteAudience,
  type InviteEmailSummary,
} from "@/server/invitations";
import {
  addParticipant,
  addParticipants,
  removeParticipant,
  updateParticipant,
  type ImportSummary,
} from "@/server/participants";

/**
 * Everything the organizer page can do.
 *
 * Each action takes the organizer token as its first argument (bound on the client with
 * `.bind`). The token is the authorization: every service call looks the exchange up by it, so
 * an action can only ever touch the exchange its caller holds the link to. Ids of participants
 * and exclusions are checked against that exchange inside the services.
 *
 * `refresh()` re-renders the page with fresh data after a change.
 */

function parseId(value: unknown, what: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
}

// --- Exchange details ---------------------------------------------------------------------

export async function updateEventAction(
  adminToken: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction("event.update", eventDetailsSchema, formData, async (details) => {
    await updateEvent(parseToken(adminToken), details);
    refresh();
    return "Details saved";
  });
}

export async function deleteEventAction(
  adminToken: string,
  confirmation: string,
): Promise<ActionResult> {
  return runAction("event.delete", async () => {
    if (typeof confirmation !== "string" || confirmation.trim().toLowerCase() !== "delete") {
      throw new AppError("invalid-input", 'Type "delete" to confirm.');
    }
    await deleteEvent(parseToken(adminToken));
    return undefined;
  });
}

// --- People -------------------------------------------------------------------------------

export async function addParticipantAction(
  adminToken: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction("participant.add", participantDetailsSchema, formData, async (details) => {
    await addParticipant(parseToken(adminToken), details);
    refresh();
    return `${details.name} added`;
  });
}

export interface ImportResult extends ImportSummary {
  /** Names the parser accepted but validation refused. Expected to be empty. */
  readonly notAdded: readonly string[];
  readonly notices: readonly RosterNotice[];
}

/** Adds everyone in a pasted list. The text is parsed again here; the preview is not trusted. */
export async function importParticipantsAction(
  adminToken: string,
  pastedText: string,
): Promise<ActionResult<ImportResult>> {
  return runAction("participant.import", async () => {
    if (typeof pastedText !== "string" || pastedText.length > LIMITS.rosterPaste) {
      throw new AppError("invalid-input", "That list is too long to import in one go.");
    }
    const roster = parseRoster(pastedText);
    const entries: ParticipantDetails[] = [];
    // The parser applies the same rules as the schema, so this stays empty; if the two ever
    // drift apart, the organizer is told who was left out instead of quietly losing them.
    const notAdded: string[] = [];
    for (const entry of roster.entries) {
      const parsed = participantDetailsSchema.safeParse({
        name: entry.name,
        email: entry.email ?? "",
        phone: entry.phone ?? "",
      });
      if (parsed.success) entries.push(parsed.data);
      else notAdded.push(entry.name);
    }
    if (entries.length === 0) {
      throw new AppError("invalid-input", "We couldn't find any names in that list.");
    }

    const summary = await addParticipants(parseToken(adminToken), entries);
    refresh();
    return { ...summary, notAdded, notices: roster.notices };
  });
}

export async function updateParticipantAction(
  adminToken: string,
  participantId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction(
    "participant.update",
    participantDetailsSchema,
    formData,
    async (details) => {
      await updateParticipant(parseToken(adminToken), parseId(participantId, "person"), details);
      refresh();
      return "Changes saved";
    },
  );
}

export async function removeParticipantAction(
  adminToken: string,
  participantId: string,
): Promise<ActionResult> {
  return runAction("participant.remove", async () => {
    await removeParticipant(parseToken(adminToken), parseId(participantId, "person"));
    refresh();
    return undefined;
  });
}

// --- Exclusions ---------------------------------------------------------------------------

export async function addExclusionAction(
  adminToken: string,
  firstParticipantId: string,
  secondParticipantId: string,
): Promise<ActionResult> {
  return runAction("exclusion.add", async () => {
    await addExclusion(
      parseToken(adminToken),
      parseId(firstParticipantId, "person"),
      parseId(secondParticipantId, "person"),
    );
    refresh();
    return undefined;
  });
}

export async function removeExclusionAction(
  adminToken: string,
  exclusionId: string,
): Promise<ActionResult> {
  return runAction("exclusion.remove", async () => {
    await removeExclusion(parseToken(adminToken), parseId(exclusionId, "exclusion"));
    refresh();
    return undefined;
  });
}

// --- The draw -----------------------------------------------------------------------------

export async function drawAction(
  adminToken: string,
): Promise<ActionResult<{ participants: number }>> {
  return runAction("draw.run", async () => {
    const result = await drawEvent(parseToken(adminToken));
    refresh();
    return result;
  });
}

export async function redrawAction(
  adminToken: string,
): Promise<ActionResult<{ redrawn: number; kept: number }>> {
  return runAction("draw.redo", async () => {
    const result = await redrawEvent(parseToken(adminToken));
    refresh();
    return result;
  });
}

export async function resetDrawAction(adminToken: string): Promise<ActionResult> {
  return runAction("draw.reset", async () => {
    await resetDraw(parseToken(adminToken));
    refresh();
    return undefined;
  });
}

// --- Invitations --------------------------------------------------------------------------

/** Records that the organizer passed a link along themselves (copied, texted, shared). */
export async function markInvitedAction(
  adminToken: string,
  participantId: string,
): Promise<ActionResult> {
  return runAction("invite.mark", async () => {
    await markInvitedByLink(parseToken(adminToken), parseId(participantId, "person"));
    refresh();
    return undefined;
  });
}

/** Takes back "sent" for someone whose message did not actually go. */
export async function clearInvitationAction(
  adminToken: string,
  participantId: string,
): Promise<ActionResult> {
  return runAction("invite.clear", async () => {
    await clearInvitation(parseToken(adminToken), parseId(participantId, "person"));
    refresh();
    return undefined;
  });
}

/**
 * Emails invitations through the connected Gmail account. `to` is a participant's id, or one of
 * the two groups a batch can go to.
 */
export async function sendInvitesAction(
  adminToken: string,
  to: string,
): Promise<ActionResult<InviteEmailSummary>> {
  return runAction("invite.email", async () => {
    const audience: InviteAudience =
      to === "not-yet-sent" || to === "not-yet-opened"
        ? to
        : { participantId: parseId(to, "person") };
    try {
      return await sendInviteEmails(parseToken(adminToken), audience);
    } finally {
      // A batch that stops part-way has still changed who counts as sent.
      refresh();
    }
  });
}

export async function emailOrganizerLinkAction(
  adminToken: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction("organizer-link.email", requiredEmailSchema, formData, async ({ email }) => {
    await sendOrganizerLinkEmail(parseToken(adminToken), email);
    return `Sent to ${email}`;
  });
}

// --- Gmail connection ---------------------------------------------------------------------

/** Starts the Google consent flow. Ends in a redirect, so it only returns when it fails. */
export async function connectGmailAction(adminToken: string): Promise<ActionResult> {
  return runAction("gmail.connect", async () => {
    const start = await startGmailConnection(parseToken(adminToken));
    const cookie = flowCookie(start.flowLifetimeSeconds);
    (await cookies()).set(cookie.name, start.flowCookie, cookie.options);
    // An external URL, so it is outside the app's typed routes.
    redirect(start.authorizationUrl as Route);
  });
}

export async function disconnectGmailAction(adminToken: string): Promise<ActionResult> {
  return runAction("gmail.disconnect", async () => {
    await disconnectGmail(parseToken(adminToken));
    refresh();
    return undefined;
  });
}
