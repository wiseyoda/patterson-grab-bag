/**
 * Expected failures: things a person can cause and should be told about ("that name is already
 * on the list"). Services throw `AppError`; the Server Action wrapper turns it into a result the
 * form can show. Anything else that is thrown is a bug or an outage and is logged, not shown.
 */

export type ErrorCode =
  | "not-found"
  | "invalid-input"
  | "conflict"
  | "limit-reached"
  | "rate-limited"
  | "roster-frozen"
  | "not-drawn"
  | "draw-impossible"
  | "email-unavailable"
  | "email-failed";

export class AppError extends Error {
  override readonly name = "AppError";

  constructor(
    readonly code: ErrorCode,
    /** Written for the person using the app. Shown as is. */
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export const notFound = (what: string): AppError =>
  new AppError("not-found", `We couldn't find that ${what}.`);
