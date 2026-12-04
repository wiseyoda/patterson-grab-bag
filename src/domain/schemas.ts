/**
 * Validation for everything that crosses the trust boundary (forms, Server Actions, URLs).
 *
 * Each schema both validates and normalizes: surrounding whitespace is trimmed, blank optional
 * fields become `null`, emails are lower-cased. Code past this point never re-checks.
 */
import { z } from "zod";

import { normalizeEmail, normalizePhone } from "./contact";
import { LIMITS } from "./limits";
import { parsePlainDate, type PlainDate } from "./plain-date";

/** Collapses runs of whitespace and removes control characters (including stray newlines). */
function singleLine(value: string): string {
  return value
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalizes newlines and removes other control characters, keeping the author's line breaks. */
function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]+/gu, "")
    .trim();
}

const requiredLine = (label: string, max: number) =>
  z
    .string()
    .transform(singleLine)
    .pipe(
      z
        .string()
        .min(1, `${label} is required.`)
        .max(max, `${label} can be at most ${max} characters.`),
    );

const optionalLine = (label: string, max: number) =>
  z
    .string()
    .transform(singleLine)
    .pipe(z.string().max(max, `${label} can be at most ${max} characters.`))
    .transform((value) => (value === "" ? null : value));

const optionalParagraphs = (label: string, max: number) =>
  z
    .string()
    .transform(multiLine)
    .pipe(z.string().max(max, `${label} can be at most ${max.toLocaleString("en-US")} characters.`))
    .transform((value) => (value === "" ? null : value));

const optionalDate = z.string().transform((value, context): PlainDate | null => {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const date = parsePlainDate(trimmed);
  if (!date) {
    context.issues.push({ code: "custom", message: "Pick a valid date.", input: value });
    return z.NEVER;
  }
  return date;
});

const optionalEmail = z.string().transform((value, context): string | null => {
  if (value.trim() === "") return null;
  const email = normalizeEmail(value);
  if (!email) {
    context.issues.push({
      code: "custom",
      message: "That email address doesn't look right.",
      input: value,
    });
    return z.NEVER;
  }
  return email;
});

const optionalPhone = z.string().transform((value, context): string | null => {
  if (value.trim() === "") return null;
  const phone = normalizePhone(value);
  if (!phone || phone.length > LIMITS.phone) {
    context.issues.push({
      code: "custom",
      message: "That phone number doesn't look right.",
      input: value,
    });
    return z.NEVER;
  }
  return phone;
});

export const eventDetailsSchema = z.object({
  name: requiredLine("A name", LIMITS.eventName),
  eventDate: optionalDate,
  budget: optionalLine("The budget", LIMITS.budget),
  rules: optionalParagraphs("The note", LIMITS.rules),
});
export type EventDetails = z.output<typeof eventDetailsSchema>;

export const participantDetailsSchema = z.object({
  name: requiredLine("A name", LIMITS.participantName),
  email: optionalEmail,
  phone: optionalPhone,
});
export type ParticipantDetails = z.output<typeof participantDetailsSchema>;

export const wishlistSchema = z.object({
  wishlist: optionalParagraphs("Your wishlist", LIMITS.wishlist),
});

export const requiredEmailSchema = z.object({
  email: optionalEmail.pipe(z.string("Enter an email address.")),
});

/**
 * Shape of the secret tokens in organizer and participant links. Version 1 issued UUIDs;
 * version 2 issues 32 URL-safe characters. Both are accepted, anything else is rejected before
 * it reaches the database.
 */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);

export const uuidSchema = z.uuid();

/** Field name to first error message, in the shape forms render. */
export type FieldErrors = Partial<Record<string, string>>;

export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && errors[field] === undefined) errors[field] = issue.message;
  }
  return errors;
}
