"use client";

import { updateParticipantAction } from "@/app/admin/[adminToken]/actions";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/limits";
import { formFeedback, useFormAction } from "@/lib/use-action";
import type { OrganizerParticipant } from "@/server/events";

interface EditPersonDialogProps {
  readonly adminToken: string;
  readonly person: OrganizerParticipant | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function EditPersonDialog({ adminToken, person, open, onClose }: EditPersonDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={person ? `Edit ${person.name}` : "Edit"}>
      {person ? (
        // Keyed by person so the form starts fresh for each one.
        <EditPersonForm key={person.id} adminToken={adminToken} person={person} onClose={onClose} />
      ) : null}
    </Dialog>
  );
}

interface EditPersonFormProps {
  readonly adminToken: string;
  readonly person: OrganizerParticipant;
  readonly onClose: () => void;
}

function EditPersonForm({ adminToken, person, onClose }: EditPersonFormProps) {
  const toast = useToast();
  const [state, formAction] = useFormAction(
    updateParticipantAction.bind(null, adminToken, person.id),
    (message) => {
      toast.success(message ?? "Changes saved");
      onClose();
    },
  );
  const { errors, values, message } = formFeedback(state);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Name"
        name="name"
        defaultValue={values.name ?? person.name}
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
        defaultValue={values.email ?? person.email ?? ""}
        error={errors.email}
        autoComplete="off"
      />
      <TextField
        label="Phone"
        optional
        name="phone"
        type="tel"
        inputMode="tel"
        defaultValue={values.phone ?? person.phone ?? ""}
        error={errors.phone}
        maxLength={LIMITS.phone}
        autoComplete="off"
      />
      <FormMessage>{message}</FormMessage>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton>Save changes</SubmitButton>
      </div>
    </form>
  );
}
