import type { InviteChannel } from "./types";

/**
 * Where a participant is on the way to knowing their match. Derived from timestamps instead of
 * being stored, so it can never disagree with them.
 */
export type ParticipantStatus =
  /** Names have not been drawn yet. */
  | { readonly kind: "waiting" }
  /** Drawn, but the organizer has not sent or shared the link. */
  | { readonly kind: "ready" }
  | { readonly kind: "invited"; readonly at: Date; readonly via: InviteChannel }
  | { readonly kind: "opened"; readonly at: Date };

export interface StatusInput {
  readonly invitedAt: Date | null;
  readonly invitedVia: InviteChannel | null;
  readonly revealedAt: Date | null;
}

export function participantStatus(participant: StatusInput, isDrawn: boolean): ParticipantStatus {
  if (!isDrawn) return { kind: "waiting" };
  if (participant.revealedAt) return { kind: "opened", at: participant.revealedAt };
  if (participant.invitedAt) {
    return { kind: "invited", at: participant.invitedAt, via: participant.invitedVia ?? "LINK" };
  }
  return { kind: "ready" };
}
