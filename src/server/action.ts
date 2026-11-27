import "server-only";

import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import { fieldErrorsFrom, tokenSchema } from "@/domain/schemas";
import type { ActionResult, FormState } from "@/lib/action-result";

import { AppError, notFound } from "./errors";
import { log } from "./logger";

/**
 * The boundary between Server Actions and the services.
 *
 * Server Actions are public HTTP endpoints: anything can call them with any arguments. These
 * helpers make every action do the same three things: validate its input, translate expected
 * failures (`AppError`) into something the interface can show, and log everything else without
 * leaking details to the caller.
 */

const UNEXPECTED = "Something went wrong on our side. Please try again.";
const INVALID_REQUEST = "That request wasn't understood. Reload the page and try again.";

/** Rejects anything that is not shaped like one of our tokens before it reaches the database. */
export function parseToken(value: unknown): string {
  const parsed = tokenSchema.safeParse(value);
  if (!parsed.success) throw notFound("link");
  return parsed.data;
}

/** Runs an action invoked from an event handler. */
export async function runAction<T>(name: string, work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    // Redirects and not-found are implemented as thrown errors; let Next.js have them back.
    unstable_rethrow(error);
    if (error instanceof AppError) return { ok: false, message: error.message };
    log.error("action.failed", error, { action: name });
    return { ok: false, message: UNEXPECTED };
  }
}

/** Runs an action bound to a form: validates the fields with `schema`, then calls `work`. */
export async function runFormAction<Schema extends z.ZodType>(
  name: string,
  schema: Schema,
  formData: FormData,
  work: (input: z.output<Schema>) => Promise<string | undefined>,
): Promise<FormState> {
  // The type is a promise the caller made, not a fact: anything can be posted to an action.
  if (!(formData instanceof FormData)) {
    return { status: "error", message: INVALID_REQUEST, fieldErrors: {}, values: {} };
  }

  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    // Next.js adds its own "$ACTION_…" bookkeeping fields; only text the person typed matters.
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }

  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };
  }

  try {
    const message = await work(parsed.data);
    return message === undefined ? { status: "success" } : { status: "success", message };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AppError) {
      return { status: "error", message: error.message, fieldErrors: {}, values };
    }
    log.error("action.failed", error, { action: name });
    return { status: "error", message: UNEXPECTED, fieldErrors: {}, values };
  }
}
