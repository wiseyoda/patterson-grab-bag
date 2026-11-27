import type { FieldErrors } from "@/domain/schemas";

/** What a Server Action called from an event handler returns. */
export type ActionResult<T = undefined> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

/**
 * What a Server Action bound to a `<form>` returns, for `useActionState`.
 *
 * React clears an uncontrolled form once its action finishes, whether or not it succeeded, so
 * on an error the submitted `values` are sent back to repopulate the fields.
 */
export type FormState =
  | { readonly status: "idle" }
  | { readonly status: "success"; readonly message?: string }
  | {
      readonly status: "error";
      readonly message?: string;
      readonly fieldErrors: FieldErrors;
      readonly values: Readonly<Record<string, string>>;
    };

export const IDLE: FormState = { status: "idle" };
