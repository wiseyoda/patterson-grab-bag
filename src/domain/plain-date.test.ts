import { describe, expect, it } from "vitest";

import {
  daysBetween,
  describeDaysAway,
  formatPlainDate,
  parsePlainDate,
  plainDateFromUtcDate,
  plainDateToUtcDate,
  todayIn,
  type PlainDate,
} from "./plain-date";

const date = (value: string): PlainDate => {
  const parsed = parsePlainDate(value);
  if (!parsed) throw new Error(`bad test date ${value}`);
  return parsed;
};

describe("parsePlainDate", () => {
  it("accepts real calendar days", () => {
    expect(parsePlainDate("2026-12-24")).toBe("2026-12-24");
    expect(parsePlainDate("2028-02-29")).toBe("2028-02-29");
  });

  it.each(["", "2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "12/24/2026", "2026-1-5"])(
    "rejects %j",
    (value) => {
      expect(parsePlainDate(value)).toBeNull();
    },
  );
});

describe("database round trip", () => {
  it("survives conversion to a UTC-midnight Date and back", () => {
    const original = date("2026-12-24");
    const asDate = plainDateToUtcDate(original);
    expect(asDate.toISOString()).toBe("2026-12-24T00:00:00.000Z");
    expect(plainDateFromUtcDate(asDate)).toBe(original);
  });
});

describe("formatPlainDate", () => {
  it("shows the same day regardless of the machine's time zone", () => {
    expect(formatPlainDate(date("2026-12-24"))).toBe("Thursday, December 24, 2026");
    expect(formatPlainDate(date("2026-12-24"), "medium")).toBe("Thu, Dec 24");
    expect(formatPlainDate(date("2026-01-01"), "short")).toBe("Jan 1");
  });
});

describe("todayIn", () => {
  it("depends on the time zone, not on UTC", () => {
    const instant = new Date("2026-12-25T03:30:00.000Z");
    expect(todayIn("UTC", instant)).toBe("2026-12-25");
    expect(todayIn("America/New_York", instant)).toBe("2026-12-24");
    expect(todayIn("Asia/Tokyo", instant)).toBe("2026-12-25");
  });
});

describe("daysBetween and describeDaysAway", () => {
  it("counts whole days across month and year boundaries", () => {
    expect(daysBetween(date("2026-11-27"), date("2026-12-24"))).toBe(27);
    expect(daysBetween(date("2026-12-31"), date("2027-01-01"))).toBe(1);
    expect(daysBetween(date("2026-12-24"), date("2026-12-20"))).toBe(-4);
  });

  it.each([
    [0, "today"],
    [1, "tomorrow"],
    [-1, "yesterday"],
    [12, "in 12 days"],
    [-3, "3 days ago"],
  ])("describes %i days as %j", (days, expected) => {
    expect(describeDaysAway(days)).toBe(expected);
  });
});
