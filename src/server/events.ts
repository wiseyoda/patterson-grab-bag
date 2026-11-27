import "server-only";

import { findDrawProblem, type DrawProblem } from "@/domain/assignment";
import { plainDateFromUtcDate, plainDateToUtcDate, type PlainDate } from "@/domain/plain-date";
import type { EventDetails } from "@/domain/schemas";
import type { InviteChannel } from "@/domain/types";

import { generateToken } from "./crypto";
import { db } from "./db";
import { gmailConfig } from "./env";
import { notFound } from "./errors";
import { withEventLock } from "./event-lock";
import { log } from "./logger";

/**
 * What the organizer is allowed to know about a participant.
 *
 * Deliberately absent: who they give to, and what their wishlist says. The organizer runs the
 * exchange blind, and is usually taking part in it. `tests/integration/blindness.test.ts` fails
 * if a recipient ever leaks into this shape.
 */
export interface OrganizerParticipant {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  /** The participant's private link token, so the organizer can pass their link along. */
  readonly accessToken: string;
  readonly hasWishlist: boolean;
  readonly invitedAt: Date | null;
  readonly invitedVia: InviteChannel | null;
  readonly revealedAt: Date | null;
}

export interface OrganizerExclusion {
  readonly id: string;
  readonly participantAId: string;
  readonly participantBId: string;
}

export type GmailStatus =
  /** The deployment has no Google credentials: the feature is hidden. */
  | { readonly state: "unavailable" }
  | { readonly state: "disconnected" }
  | { readonly state: "connected"; readonly address: string }
  /** Google rejected the stored authorization; the organizer has to connect again. */
  | { readonly state: "revoked"; readonly address: string };

export interface OrganizerEvent {
  readonly id: string;
  readonly adminToken: string;
  readonly name: string;
  readonly eventDate: PlainDate | null;
  readonly budget: string | null;
  readonly rules: string | null;
  readonly drawnAt: Date | null;
  readonly createdAt: Date;
  readonly participants: readonly OrganizerParticipant[];
  readonly exclusions: readonly OrganizerExclusion[];
  /** Why names cannot be drawn (or redrawn) right now, or `null` if they can. */
  readonly drawProblem: DrawProblem | null;
  readonly gmail: GmailStatus;
}

export async function createEvent(details: EventDetails): Promise<{ adminToken: string }> {
  const event = await db().event.create({
    data: { ...toEventColumns(details), adminToken: generateToken() },
    select: { id: true, adminToken: true },
  });
  log.info("event.created", { eventId: event.id });
  return { adminToken: event.adminToken };
}

/** Everything the organizer page shows, or `null` if the link is not (or no longer) valid. */
export async function getOrganizerEvent(adminToken: string): Promise<OrganizerEvent | null> {
  const event = await db().event.findUnique({
    where: { adminToken },
    select: {
      id: true,
      adminToken: true,
      name: true,
      eventDate: true,
      budget: true,
      rules: true,
      drawnAt: true,
      createdAt: true,
      participants: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          accessToken: true,
          wishlist: true,
          invitedAt: true,
          invitedVia: true,
          revealedAt: true,
          // Read only to work out whether a redraw is possible. Never returned.
          recipientId: true,
        },
      },
      exclusions: {
        orderBy: { createdAt: "asc" },
        select: { id: true, participantAId: true, participantBId: true },
      },
      gmailCredential: { select: { gmailAddress: true, revokedAt: true } },
    },
  });
  if (!event) return null;

  const isDrawn = event.drawnAt !== null;
  const keep = new Map<string, string>();
  if (isDrawn) {
    for (const participant of event.participants) {
      if (participant.revealedAt && participant.recipientId) {
        keep.set(participant.id, participant.recipientId);
      }
    }
  }

  return {
    id: event.id,
    adminToken: event.adminToken,
    name: event.name,
    eventDate: event.eventDate ? plainDateFromUtcDate(event.eventDate) : null,
    budget: event.budget,
    rules: event.rules,
    drawnAt: event.drawnAt,
    createdAt: event.createdAt,
    participants: event.participants.map(
      ({ wishlist, recipientId: _recipientId, ...participant }): OrganizerParticipant => ({
        ...participant,
        hasWishlist: wishlist !== null,
      }),
    ),
    exclusions: event.exclusions,
    drawProblem: findDrawProblem({
      participants: event.participants.map((participant) => participant.id),
      exclusions: event.exclusions.map(
        (exclusion) => [exclusion.participantAId, exclusion.participantBId] as const,
      ),
      keep,
    }),
    gmail: gmailStatus(event.gmailCredential),
  };
}

export async function updateEvent(adminToken: string, details: EventDetails): Promise<void> {
  await withEventLock({ adminToken }, async (tx, event) => {
    await tx.event.update({ where: { id: event.id }, data: toEventColumns(details) });
  });
}

/** Deletes the exchange and, through cascading foreign keys, everything that belongs to it. */
export async function deleteEvent(adminToken: string): Promise<void> {
  const { count } = await db().event.deleteMany({ where: { adminToken } });
  if (count === 0) throw notFound("exchange");
  log.info("event.deleted");
}

function toEventColumns(details: EventDetails) {
  return {
    name: details.name,
    eventDate: details.eventDate ? plainDateToUtcDate(details.eventDate) : null,
    budget: details.budget,
    rules: details.rules,
  };
}

function gmailStatus(
  credential: { gmailAddress: string; revokedAt: Date | null } | null,
): GmailStatus {
  if (!gmailConfig()) return { state: "unavailable" };
  if (!credential) return { state: "disconnected" };
  return credential.revokedAt
    ? { state: "revoked", address: credential.gmailAddress }
    : { state: "connected", address: credential.gmailAddress };
}
