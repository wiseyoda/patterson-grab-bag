"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteEventAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { forgetExchange } from "@/lib/recent-exchanges";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent } from "@/server/events";

import { Section } from "./section";

export function DeleteSection({ event }: { readonly event: OrganizerEvent }) {
  const [open, setOpen] = useState(false);

  return (
    <Section
      id="delete"
      title="Delete this exchange"
      description="Removes the exchange, everyone in it, their wishlists and every link. This can't be undone."
    >
      <div>
        <Button
          variant="secondary"
          className="border-berry/40 text-berry hover:bg-berry-wash"
          onClick={() => {
            setOpen(true);
          }}
        >
          Delete exchange
        </Button>
      </div>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={`Delete ${event.name}?`}
        description="Everyone's links stop working straight away, and nothing can be recovered."
      >
        <DeleteForm
          event={event}
          onClose={() => {
            setOpen(false);
          }}
        />
      </Dialog>
    </Section>
  );
}

function DeleteForm({
  event,
  onClose,
}: {
  readonly event: OrganizerEvent;
  readonly onClose: () => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  const router = useRouter();
  const toast = useToast();
  const [remove, removing] = useAction(deleteEventAction.bind(null, event.adminToken), () => {
    forgetExchange(event.adminToken);
    toast.success(`${event.name} deleted`);
    router.replace("/");
  });
  const confirmed = confirmation.trim().toLowerCase() === "delete";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(submitEvent) => {
        submitEvent.preventDefault();
        if (confirmed) remove(confirmation);
      }}
    >
      <TextField
        label='Type "delete" to confirm'
        value={confirmation}
        onChange={(changeEvent) => {
          setConfirmation(changeEvent.target.value);
        }}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Keep it
        </Button>
        <Button type="submit" variant="danger" disabled={!confirmed} pending={removing}>
          Delete forever
        </Button>
      </div>
    </form>
  );
}
