"use client";

import { CalendarDays, Pencil, Wallet } from "lucide-react";
import { useState } from "react";

import { updateEventAction } from "@/app/admin/[adminToken]/actions";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage, TextAreaField, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/limits";
import { daysBetween, describeDaysAway, formatPlainDate, todayIn } from "@/domain/plain-date";
import { formFeedback, useFormAction } from "@/lib/use-action";
import { useHydrated } from "@/lib/use-hydrated";
import type { OrganizerEvent } from "@/server/events";

interface OrganizerHeaderProps {
  readonly event: OrganizerEvent;
}

export function OrganizerHeader({ event }: OrganizerHeaderProps) {
  const [editing, setEditing] = useState(false);
  const hasDetails = event.eventDate !== null || event.budget !== null || event.rules !== null;

  return (
    <header className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-[clamp(2rem,4vw+1rem,3.25rem)] leading-[1.02] tracking-[-0.03em]">
          {event.name}
        </h1>
        <Button
          variant="secondary"
          size="sm"
          className="mt-1.5"
          icon={<Pencil aria-hidden="true" className="size-3.5" />}
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit
        </Button>
      </div>

      {hasDetails ? (
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-ink-soft">
          {event.eventDate ? (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Date</dt>
              <CalendarDays aria-hidden="true" className="size-4 text-ink-faint" />
              <dd>
                {formatPlainDate(event.eventDate, "long")} <Countdown eventDate={event.eventDate} />
              </dd>
            </div>
          ) : null}
          {event.budget ? (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Budget</dt>
              <Wallet aria-hidden="true" className="size-4 text-ink-faint" />
              <dd>Budget {event.budget}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="text-ink-faint">
          No date, budget or note yet. Add them with Edit and everyone will see them on their page.
        </p>
      )}

      {event.rules ? (
        <p className="max-w-prose border-l-2 border-line-strong pl-4 whitespace-pre-line text-ink-soft">
          {event.rules}
        </p>
      ) : null}

      <EditDetailsDialog
        event={event}
        open={editing}
        onClose={() => {
          setEditing(false);
        }}
      />
    </header>
  );
}

function Countdown({
  eventDate,
}: {
  readonly eventDate: NonNullable<OrganizerEvent["eventDate"]>;
}) {
  // "Today" depends on where the viewer is, which the server cannot know.
  const hydrated = useHydrated();
  if (!hydrated) return null;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <span className="text-ink-faint">
      ({describeDaysAway(daysBetween(todayIn(zone), eventDate))})
    </span>
  );
}

interface EditDetailsDialogProps {
  readonly event: OrganizerEvent;
  readonly open: boolean;
  readonly onClose: () => void;
}

function EditDetailsDialog({ event, open, onClose }: EditDetailsDialogProps) {
  const toast = useToast();
  const [state, formAction] = useFormAction(
    updateEventAction.bind(null, event.adminToken),
    (message) => {
      toast.success(message ?? "Details saved");
      onClose();
    },
  );
  const { errors, values, message } = formFeedback(state);

  return (
    <Dialog open={open} onClose={onClose} title="Exchange details">
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Name"
          name="name"
          defaultValue={values.name ?? event.name}
          error={errors.name}
          maxLength={LIMITS.eventName}
          autoComplete="off"
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Date"
            optional
            name="eventDate"
            type="date"
            defaultValue={values.eventDate ?? event.eventDate ?? ""}
            error={errors.eventDate}
          />
          <TextField
            label="Budget"
            optional
            name="budget"
            placeholder="$25"
            defaultValue={values.budget ?? event.budget ?? ""}
            error={errors.budget}
            maxLength={LIMITS.budget}
            autoComplete="off"
          />
        </div>
        <TextAreaField
          label="Note for everyone"
          optional
          name="rules"
          rows={4}
          defaultValue={values.rules ?? event.rules ?? ""}
          error={errors.rules}
          maxLength={LIMITS.rules}
          hint="Shown on each person's page. Gift rules, where you're meeting, anything they should know."
        />
        <FormMessage>{message}</FormMessage>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton>Save details</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
