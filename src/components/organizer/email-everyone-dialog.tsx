"use client";

import { sendInvitesAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent, OrganizerParticipant } from "@/server/events";

interface EmailEveryoneDialogProps {
  readonly event: OrganizerEvent;
  readonly recipients: readonly OrganizerParticipant[];
  readonly open: boolean;
  readonly onClose: () => void;
}

/** Confirms, then emails everyone who has an address and has not opened their slip. */
export function EmailEveryoneDialog({
  event,
  recipients,
  open,
  onClose,
}: EmailEveryoneDialogProps) {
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
