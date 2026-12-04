"use client";

import { useActionState, useTransition } from "react";

import { useToast } from "@/components/ui/toast";

import { IDLE, type ActionResult, type FormState } from "./action-result";

/**
 * Calls a Server Action from an event handler: tracks whether it is running and shows the
 * failure message if it does not work. `onSuccess` runs with the action's result.
 */
export function useAction<Args extends unknown[], T>(
  action: (...args: Args) => Promise<ActionResult<T>>,
  onSuccess?: (data: T) => void,
): readonly [run: (...args: Args) => void, pending: boolean] {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const run = (...args: Args): void => {
    startTransition(async () => {
      const result = await action(...args);
      if (result.ok) onSuccess?.(result.data);
      else toast.error(result.message);
    });
  };
  return [run, pending];
}

/**
 * Binds a Server Action to a `<form>`. Returns the latest state (for field errors and values)
 * and the function to pass as the form's `action`. `onSuccess` runs once per successful submit.
 */
export function useFormAction(
  action: (previous: FormState, formData: FormData) => Promise<FormState>,
  onSuccess?: (message: string | undefined) => void,
): readonly [state: FormState, formAction: (formData: FormData) => void, pending: boolean] {
  return useActionState(async (previous: FormState, formData: FormData) => {
    const next = await action(previous, formData);
    if (next.status === "success") onSuccess?.(next.message);
    return next;
  }, IDLE);
}

/** Field errors and submitted values from a form state, empty unless the last submit failed. */
export function formFeedback(state: FormState) {
  return state.status === "error"
    ? { errors: state.fieldErrors, values: state.values, message: state.message }
    : { errors: {}, values: {} as Readonly<Record<string, string>>, message: undefined };
}
