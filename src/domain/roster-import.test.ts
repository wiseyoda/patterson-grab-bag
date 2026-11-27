import { describe, expect, it } from "vitest";

import { parseRoster } from "./roster-import";

describe("parseRoster", () => {
  it("reads a spreadsheet paste with a header row", () => {
    const text = [
      "Name\tPhone\tE-mail",
      "Katie Patterson\t412-555-0139\tkatie@example.com",
      "Patrick Patterson\t\tPatrick@Example.com",
      "Bill Wolfe\t412-555-0147\t",
    ].join("\n");

    expect(parseRoster(text)).toEqual({
      entries: [
        { name: "Katie Patterson", phone: "412-555-0139", email: "katie@example.com" },
        { name: "Patrick Patterson", phone: null, email: "patrick@example.com" },
        { name: "Bill Wolfe", phone: "412-555-0147", email: null },
      ],
      notices: [],
    });
  });

  it("does not care which column the email and phone are in", () => {
    const text =
      "sam@example.com, Sam Rivera, (412) 555-0100\nAlex Kim; +1 412 555 0101; alex@example.com";

    expect(parseRoster(text).entries).toEqual([
      { name: "Sam Rivera", email: "sam@example.com", phone: "(412) 555-0100" },
      { name: "Alex Kim", email: "alex@example.com", phone: "+1 412 555 0101" },
    ]);
  });

  it("reads names on their own, one per line", () => {
    expect(parseRoster("Alex\n\n  Jordan  \r\nTaylor Swift\n").entries).toEqual([
      { name: "Alex", email: null, phone: null },
      { name: "Jordan", email: null, phone: null },
      { name: "Taylor Swift", email: null, phone: null },
    ]);
  });

  it("reads the format email clients use", () => {
    expect(
      parseRoster('"Katie Patterson" <katie@example.com>\nBill Wolfe 412-555-0147').entries,
    ).toEqual([
      { name: "Katie Patterson", email: "katie@example.com", phone: null },
      { name: "Bill Wolfe", email: null, phone: "412-555-0147" },
    ]);
  });

  it("keeps a person whose email is mistyped and says so", () => {
    expect(parseRoster("Jo\tjo@nowhere")).toEqual({
      entries: [{ name: "Jo", email: null, phone: null }],
      notices: [{ line: 1, message: `"jo@nowhere" doesn't look like an email address.` }],
    });
  });

  it("skips lines it cannot use and explains why", () => {
    const text = ["Alex", "alex@example.com", "alex", "x".repeat(61)].join("\n");

    expect(parseRoster(text)).toEqual({
      entries: [{ name: "Alex", email: null, phone: null }],
      notices: [
        { line: 2, message: "No name on this line, so it was skipped." },
        { line: 3, message: "alex is listed more than once." },
        { line: 4, message: "That name is longer than 60 characters, so it was skipped." },
      ],
    });
  });

  it("treats a first line of real data as data, not a header", () => {
    expect(parseRoster("Person McName\nphone").entries.map((entry) => entry.name)).toEqual([
      "Person McName",
      "phone",
    ]);
  });

  it("returns nothing for empty input", () => {
    expect(parseRoster("  \n\n")).toEqual({ entries: [], notices: [] });
  });
});
