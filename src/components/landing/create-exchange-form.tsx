"use client";

import { ArrowRight } from "lucide-react";
import { useActionState } from "react";

import { createExchangeAction } from "@/app/actions";
import { SubmitButton } from "@/components/ui/button";
import { FormMessage, TextField } from "@/components/ui/field";
import { LIMITS } from "@/domain/limits";
import { IDLE } from "@/lib/action-result";

export function CreateExchangeForm() {
  const [state, action] = useActionState(createExchangeAction, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const values = state.status === "error" ? state.values : {};

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <TextField
        label="What's the occasion?"
        name="name"
        placeholder="Wolfe family Secret Santa"
        defaultValue={values.name}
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
          defaultValue={values.eventDate}
          error={errors.eventDate}
        />
        <TextField
          label="Budget"
          optional
          name="budget"
          placeholder="$25"
          defaultValue={values.budget}
          error={errors.budget}
          maxLength={LIMITS.budget}
          autoComplete="off"
        />
      </div>
      <FormMessage>{state.status === "error" ? state.message : null}</FormMessage>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SubmitButton icon={<ArrowRight aria-hidden="true" className="order-last size-4" />}>
          Start an exchange
        </SubmitButton>
        <p className="text-sm text-ink-faint">Free, and no account to create.</p>
      </div>
    </form>
  );
}
