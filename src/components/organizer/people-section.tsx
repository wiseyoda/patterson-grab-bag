"use client";

import { ClipboardList, Mail, NotebookPen, Pencil, Plus, X } from "lucide-react";
import { useRef, useState } from "react";

import {
  addParticipantAction,
  removeParticipantAction,
  sendInvitesAction,
} from "@/app/admin/[adminToken]/actions";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { initials } from "@/domain/contact";
import { LIMITS } from "@/domain/limits";
import { participantStatus } from "@/domain/participant-status";
import { cn } from "@/lib/cn";
import { formFeedback, useAction, useFormAction } from "@/lib/use-action";
import { useDialogTarget } from "@/lib/use-dialog-target";
import type { OrganizerEvent, OrganizerParticipant } from "@/server/events";

import { EditPersonDialog } from "./edit-person-dialog";
import { PasteListDialog } from "./paste-list-dialog";
import { PersonStatus } from "./person-status";
import { Section } from "./section";
import { SendLinkDialog } from "./send-link-dialog";

interface PeopleSectionProps {
  readonly event: OrganizerEvent;
  /** The site's public origin, for building each person's link. */
  readonly origin: string;
}

export function PeopleSection({ event, origin }: PeopleSectionProps) {
  const isDrawn = event.drawnAt !== null;
  const [pasting, setPasting] = useState(false);
  const [confirmingEmails, setConfirmingEmails] = useState(false);
  const editing = useDialogTarget<OrganizerParticipant>();
  const sending = useDialogTarget<OrganizerParticipant>();

  const emailable = event.participants.filter(
    (person) => person.email !== null && person.revealedAt === null,
  );
  const canEmailEveryone = isDrawn && event.gmail.state === "connected" && emailable.length > 0;

  return (
    <Section
      id="people"
      title={isDrawn ? "Everyone's links" : "People"}
      description={
        isDrawn
          ? "Each link shows one person who they drew, so send it to that person and nobody else."
          : "Everyone taking part, including you."
      }
      actions={
        isDrawn ? (
          canEmailEveryone ? (
            <Button
              size="sm"
              icon={<Mail aria-hidden="true" className="size-4" />}
              onClick={() => {
                setConfirmingEmails(true);
              }}
            >
              Email everyone
            </Button>
          ) : null
        ) : (
          <Button
            variant="secondary"
            size="sm"
            icon={<ClipboardList aria-hidden="true" className="size-4" />}
            onClick={() => {
              setPasting(true);
            }}
          >
            Paste a list
          </Button>
        )
      }
    >
      {isDrawn ? null : <AddPersonForm adminToken={event.adminToken} />}

      {event.participants.length === 0 ? (
        <p className="rounded-panel border border-dashed border-line-strong px-5 py-8 text-center text-ink-soft">
          Nobody yet. Start with yourself, then add everyone else.
        </p>
      ) : (
        <ul
          aria-label="People in this exchange"
          className="flex flex-col divide-y divide-line border-y border-line"
        >
          {event.participants.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              adminToken={event.adminToken}
              isDrawn={isDrawn}
              onEdit={() => {
                editing.show(person);
              }}
              onSend={() => {
                sending.show(person);
              }}
            />
          ))}
        </ul>
      )}

      <PasteListDialog
        adminToken={event.adminToken}
        open={pasting}
        onClose={() => {
          setPasting(false);
        }}
      />
      <EditPersonDialog
        adminToken={event.adminToken}
        person={editing.target}
        open={editing.open}
        onClose={editing.hide}
      />
      <SendLinkDialog
        event={event}
        origin={origin}
        // Read the live row, so the dialog reflects a status change made while it is open.
        person={
          event.participants.find((person) => person.id === sending.target?.id) ?? sending.target
        }
        open={sending.open}
        onClose={sending.hide}
      />
      <EmailEveryoneDialog
        event={event}
        recipients={emailable}
        open={confirmingEmails}
        onClose={() => {
          setConfirmingEmails(false);
        }}
      />
    </Section>
  );
}

function AddPersonForm({ adminToken }: { readonly adminToken: string }) {
  const nameField = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [state, formAction] = useFormAction(
    addParticipantAction.bind(null, adminToken),
    (message) => {
      if (message) toast.success(message);
      // Ready for the next name without reaching for the mouse.
      nameField.current?.focus();
    },
  );
  const { errors, values, message } = formFeedback(state);

  return (
    <form
      action={formAction}
      noValidate
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <div className="grid gap-3 sm:grid-cols-[1.1fr_1.4fr_1fr_auto] sm:items-start">
        <TextField
          ref={nameField}
          label="Name"
          name="name"
          placeholder="Katie"
          defaultValue={values.name}
          error={errors.name}
          maxLength={LIMITS.participantName}
          autoComplete="off"
          required
        />
        <TextField
          label="Email"
          optional
          name="email"
          type="email"
          inputMode="email"
          placeholder="katie@example.com"
          defaultValue={values.email}
          error={errors.email}
          autoComplete="off"
        />
        <TextField
          label="Phone"
          optional
          name="phone"
          type="tel"
          inputMode="tel"
          placeholder="412-555-0139"
          defaultValue={values.phone}
          error={errors.phone}
          maxLength={LIMITS.phone}
          autoComplete="off"
        />
        {/* Offset by the label's height so the button lines up with the inputs. */}
        <SubmitButton
          className="sm:mt-[1.625rem]"
          icon={<Plus aria-hidden="true" className="size-4" />}
        >
          Add
        </SubmitButton>
      </div>
      <FormMessage>{message}</FormMessage>
    </form>
  );
}

interface PersonRowProps {
  readonly person: OrganizerParticipant;
  readonly adminToken: string;
  readonly isDrawn: boolean;
  readonly onEdit: () => void;
  readonly onSend: () => void;
}

function PersonRow({ person, adminToken, isDrawn, onEdit, onSend }: PersonRowProps) {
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
  readonly children: React.ReactNode;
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

interface EmailEveryoneDialogProps {
  readonly event: OrganizerEvent;
  readonly recipients: readonly OrganizerParticipant[];
  readonly open: boolean;
  readonly onClose: () => void;
}

function EmailEveryoneDialog({ event, recipients, open, onClose }: EmailEveryoneDialogProps) {
  const toast = useToast();
  const [send, sending] = useAction(sendInvitesAction.bind(null, event.adminToken), (summary) => {
    if (summary.failed.length === 0) {
      toast.success(summary.sent === 1 ? "1 email sent" : `${summary.sent} emails sent`);
    } else {
      const names = summary.failed.map((failure) => failure.name).join(", ");
      toast.error(`${summary.sent} sent. Couldn't send to ${names}.`);
    }
    onClose();
  });

  const unopened = event.participants.filter((person) => person.revealedAt === null);
  const withoutEmail = unopened.filter((person) => person.email === null);
  const count = recipients.length;
  const address = event.gmail.state === "connected" ? event.gmail.address : "";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={count === 1 ? "Email 1 person?" : `Email ${count} people?`}
      description={
        <>
          Everyone who hasn&rsquo;t opened their slip yet gets their own private link, sent from{" "}
          <strong className="font-medium text-ink">{address}</strong>.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            pending={sending}
            onClick={() => {
              send();
            }}
          >
            {count === 1 ? "Send 1 email" : `Send ${count} emails`}
          </Button>
        </>
      }
    >
      {withoutEmail.length > 0 ? (
        <p className="rounded-control bg-sunken px-3 py-2.5 text-sm text-ink-soft">
          No email address for {withoutEmail.map((person) => person.name).join(", ")}. Use
          &ldquo;Send link&rdquo; next to their name to text or copy it instead.
        </p>
      ) : null}
    </Dialog>
  );
}
