"use client";

import { ClipboardList, Mail } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useDialogTarget } from "@/lib/use-dialog-target";
import type { OrganizerEvent, OrganizerParticipant } from "@/server/events";

import { AddPersonForm } from "./add-person-form";
import { EditPersonDialog } from "./edit-person-dialog";
import { EmailEveryoneDialog } from "./email-everyone-dialog";
import { PasteListDialog } from "./paste-list-dialog";
import { PersonRow } from "./person-row";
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
