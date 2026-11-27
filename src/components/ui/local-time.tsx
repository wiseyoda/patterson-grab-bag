"use client";

import { useHydrated } from "@/lib/use-hydrated";

interface LocalTimeProps {
  readonly date: Date;
  /** "date" gives "Nov 27"; "datetime" gives "Nov 27, 3:02 PM". */
  readonly format?: "date" | "datetime";
}

const FORMATS: Record<NonNullable<LocalTimeProps["format"]>, Intl.DateTimeFormatOptions> = {
  date: { month: "short", day: "numeric" },
  datetime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
};

/**
 * A moment in time, shown in the viewer's own time zone. The server does not know that zone, so
 * the first render uses UTC and the text settles to local time once the page is interactive.
 */
export function LocalTime({ date, format = "date" }: LocalTimeProps) {
  const hydrated = useHydrated();
  const text = new Intl.DateTimeFormat("en-US", {
    ...FORMATS[format],
    ...(hydrated ? {} : { timeZone: "UTC" }),
  }).format(date);

  return <time dateTime={date.toISOString()}>{text}</time>;
}
