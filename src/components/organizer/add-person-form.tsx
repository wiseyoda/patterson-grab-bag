"use client";

import { Plus } from "lucide-react";
import { useRef } from "react";

import { addParticipantAction } from "@/app/admin/[adminToken]/actions";
import { SubmitButton } from "@/components/ui/button";
import { FormMessage, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/limits";
import { formFeedback, useFormAction } from "@/lib/use-action";

/** The inline form for adding one person at a time. Built for typing a list quickly. */
export function AddPersonForm({ adminToken }: { readonly adminToken: string }) {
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
