"use client";

import { useState } from "react";

import { sendInvitesAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent, OrganizerParticipant } from "@/server/events";
import type { InviteEmailSummary } from "@/server/invitations";

/** A first send to everyone still waiting for their link, or a reminder to those yet to open. */
export type BulkEmailAudience = "not-yet-sent" | "not-yet-opened";

interface EmailEveryoneDialogProps {
  readonly event: OrganizerEvent;
  readonly audience: BulkEmailAudience;
  /** The people in the audience who have an email address. */
  readonly recipients: readonly OrganizerParticipant[];
  /** The people in the audience who do not, and so need their link some other way. */
  readonly withoutEmail: readonly OrganizerParticipant[];
  readonly open: boolean;
  readonly onClose: () => void;
}

const people = (count: number): string => (count === 1 ? "1 person" : `${count} people`);
const emails = (count: number): string => (count === 1 ? "1 email" : `${count} emails`);

/**
 * Confirms, then emails a group their links through the organizer's Gmail.
 *
 * A clean send closes with a short confirmation. Anything less stays on screen until read: who
 * could not be reached is information the organizer has to act on, not a passing notice.
 */
export function EmailEveryoneDialog({
  event,
  audience,
  recipients,
  withoutEmail,
  open,
  onClose,
}: EmailEveryoneDialogProps) {
  const toast = useToast();
  // What a batch that did not go cleanly left behind, with the audience it was sent to: by the
  // time it is read, the page behind may have moved on from "first send" to "reminder".
  const [outcome, setOutcome] = useState<
    (InviteEmailSummary & { readonly audience: BulkEmailAudience }) | null
  >(null);
  const [send, sending] = useAction(sendInvitesAction.bind(null, event.adminToken), (summary) => {
    if (summary.failed.length === 0 && summary.stoppedBecause === null) {
      toast.success(`${emails(summary.sent)} sent`);
      onClose();
    } else {
      setOutcome({ ...summary, audience });
    }
  });

  const close = (): void => {
    onClose();
    setOutcome(null);
  };

  if (outcome) {
    return (
      <Dialog
        open={open}
        onClose={close}
        title={`${emails(outcome.sent)} sent, ${outcome.failed.length + outcome.notAttempted} not`}
        footer={<Button onClick={close}>Done</Button>}
      >
        <div className="flex flex-col gap-3 text-[0.9375rem]">
          {outcome.failed.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
              {outcome.failed.map((failure) => (
                <li key={failure.name} className="flex flex-col px-3 py-2">
                  <span className="font-medium">{failure.name}</span>
                  <span className="text-sm text-ink-soft">{failure.reason}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {outcome.stoppedBecause ? (
            <p className="text-ink-soft">
              {outcome.stoppedBecause}
              {outcome.notAttempted > 0 ? ` ${people(outcome.notAttempted)} still to go.` : null}
            </p>
          ) : null}
          {outcome.notAttempted > 0 ? (
            <p className="text-ink-soft">
              {outcome.audience === "not-yet-sent"
                ? "Sending again picks up where this left off: nobody who was sent their link gets another."
                : "Sending the reminder again would start from the top. To reach only the people still to go, use \u201cSend again\u201d next to each name."}
            </p>
          ) : outcome.failed.length > 0 ? (
            <p className="text-ink-soft">
              Check the address, or use &ldquo;Send link&rdquo; next to their name to text or copy
              it instead.
            </p>
          ) : null}
        </div>
      </Dialog>
    );
  }

  const count = recipients.length;
  const address = event.gmail.state === "connected" ? event.gmail.address : "";
  const isReminder = audience === "not-yet-opened";

  return (
    <Dialog
      open={open}
      onClose={close}
      title={isReminder ? `Remind ${people(count)}?` : `Email ${people(count)}?`}
      description={
        <>
          {isReminder
            ? "Everyone who hasn't opened their slip gets their private link again, sent from "
            : "Everyone who hasn't been sent their private link gets it now, from "}
          <strong className="font-medium text-ink">{address}</strong>.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            pending={sending}
            onClick={() => {
              send(audience);
            }}
          >
            Send {emails(count)}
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
