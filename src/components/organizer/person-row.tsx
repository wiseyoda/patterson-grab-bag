"use client";

import { NotebookPen, Pencil, X } from "lucide-react";
import type { ReactNode } from "react";

import { removeParticipantAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { initials } from "@/domain/contact";
import { participantStatus } from "@/domain/participant-status";
import { cn } from "@/lib/cn";
import { useAction } from "@/lib/use-action";
import type { OrganizerParticipant } from "@/server/events";

import { PersonStatus } from "./person-status";

interface PersonRowProps {
  readonly person: OrganizerParticipant;
  readonly adminToken: string;
  readonly isDrawn: boolean;
  readonly onEdit: () => void;
  readonly onSend: () => void;
}

/** One person in the roster: who they are, where their link has got to, and what can be done. */
export function PersonRow({ person, adminToken, isDrawn, onEdit, onSend }: PersonRowProps) {
  const toast = useToast();
  const [remove, removing] = useAction(removeParticipantAction.bind(null, adminToken), () => {
    toast.success(`${person.name} removed`);
  });
  const status = participantStatus(person, isDrawn);
  const contact = [person.email, person.phone].filter(Boolean).join(", ");

  return (
    <li className={cn("flex items-center gap-3 py-3", removing && "opacity-50")}>
      <span
        aria-hidden="true"
        // Dropped on the very narrowest phones, where the name needs the room more.
        className="hidden size-10 shrink-0 place-items-center rounded-full bg-accent-wash text-sm font-semibold text-accent min-[22.5rem]:grid"
      >
        {initials(person.name)}
      </span>

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="min-w-0 font-medium wrap-anywhere sm:truncate">{person.name}</span>
          {person.hasWishlist ? (
            <span
              className="inline-flex shrink-0 items-center gap-1 text-xs text-ink-faint"
              title={`${person.name} has written a wishlist`}
            >
              <NotebookPen aria-hidden="true" className="size-3.5" />
              <span className="sr-only sm:not-sr-only">Wishlist</span>
            </span>
          ) : null}
        </span>
        <span className="flex flex-wrap gap-x-3 text-sm text-ink-faint">
          <PersonStatus status={status} />
          <span className={cn("truncate", isDrawn && "hidden sm:inline")}>
            {contact === "" ? "No contact details" : contact}
          </span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isDrawn ? (
          <Button variant={status.kind === "ready" ? "soft" : "quiet"} size="sm" onClick={onSend}>
            {status.kind === "ready" ? "Send link" : "Send again"}
          </Button>
        ) : null}
        <IconButton label={`Edit ${person.name}`} onClick={onEdit}>
          <Pencil aria-hidden="true" className="size-4" />
        </IconButton>
        {isDrawn ? null : (
          <IconButton
            label={`Remove ${person.name}`}
            disabled={removing}
            onClick={() => {
              remove(person.id);
            }}
          >
            <X aria-hidden="true" className="size-4" />
          </IconButton>
        )}
      </div>
    </li>
  );
}

interface IconButtonProps {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 cursor-pointer place-items-center rounded-control text-ink-faint transition-colors hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}
