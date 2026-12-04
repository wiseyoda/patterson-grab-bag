/**
 * Calendar dates without a time or a time zone ("the party is on 24 December").
 *
 * JavaScript's `Date` is an instant, and treating a calendar date as one is how "Dec 24" turns
 * into "Dec 23" for anyone west of Greenwich. Inside the app an event date is always a
 * `PlainDate` string; it is converted to a `Date` pinned to UTC midnight only at the database
 * boundary and when formatting.
 */

declare const plainDateBrand: unique symbol;

/** An ISO 8601 calendar date, `YYYY-MM-DD`, known to be a real day. */
export type PlainDate = string & { readonly [plainDateBrand]: true };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses `YYYY-MM-DD`. Returns `null` for anything else, including days that do not exist. */
export function parsePlainDate(value: string): PlainDate | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;

  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  // `Date.UTC` rolls impossible days over (31 February becomes 3 March), so compare back.
  const isRealDay =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealDay && year >= 1 ? (value as PlainDate) : null;
}

/** The instant of UTC midnight on that day: the form Postgres `DATE` columns travel in. */
export function plainDateToUtcDate(date: PlainDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Reads the calendar day out of a `Date` pinned to UTC midnight. */
export function plainDateFromUtcDate(date: Date): PlainDate {
  return date.toISOString().slice(0, 10) as PlainDate;
}

/** Today's calendar date in the given IANA time zone (the viewer's, or UTC on the server). */
export function todayIn(timeZone: string, now: Date = new Date()): PlainDate {
  // The Swedish locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(
    now,
  ) as PlainDate;
}

/** Whole days from `from` to `to`. Negative when `to` is in the past. */
export function daysBetween(from: PlainDate, to: PlainDate): number {
  const millisecondsPerDay = 86_400_000;
  return Math.round(
    (plainDateToUtcDate(to).getTime() - plainDateToUtcDate(from).getTime()) / millisecondsPerDay,
  );
}

export type PlainDateStyle = "long" | "medium" | "short";

const FORMATS: Record<PlainDateStyle, Intl.DateTimeFormatOptions> = {
  /** Thursday, December 24, 2026 */
  long: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
  /** Thu, Dec 24 */
  medium: { weekday: "short", month: "short", day: "numeric" },
  /** Dec 24 */
  short: { month: "short", day: "numeric" },
};

/** Formats a calendar date for display. Always the same day, whatever the viewer's time zone. */
export function formatPlainDate(
  date: PlainDate,
  style: PlainDateStyle = "long",
  locale = "en-US",
): string {
  return new Intl.DateTimeFormat(locale, { ...FORMATS[style], timeZone: "UTC" }).format(
    plainDateToUtcDate(date),
  );
}

/** "today", "tomorrow", "in 12 days", "3 days ago": for countdowns next to the date. */
export function describeDaysAway(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}
