import { describe, expect, it } from "vitest";

import {
  firstName,
  initials,
  normalizeEmail,
  normalizePhone,
  phoneForLink,
  slipLabel,
} from "./contact";

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Katie@Example.COM ")).toBe("katie@example.com");
  });

  it.each([
    "",
    "katie",
    "katie@",
    "@example.com",
    "katie@example",
    "katie @example.com",
    "katie@exa mple.com",
    "a@b.c",
    "katie@example.com\r\nBcc: everyone@example.com",
    "Katie <katie@example.com>",
    `${"x".repeat(250)}@example.com`,
  ])("rejects %j", (value) => {
    expect(normalizeEmail(value)).toBeNull();
  });
});

describe("normalizePhone", () => {
  it("keeps readable formatting", () => {
    expect(normalizePhone(" (412)  555-0123 ")).toBe("(412) 555-0123");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });

  it.each(["", "call me", "555", "1234567890123456", "412-555-0123 ext 9"])(
    "rejects %j",
    (value) => {
      expect(normalizePhone(value)).toBeNull();
    },
  );
});

describe("phoneForLink", () => {
  it("strips formatting but keeps the international prefix", () => {
    expect(phoneForLink("(412) 555-0123")).toBe("4125550123");
    expect(phoneForLink("+44 20 7946 0958")).toBe("+442079460958");
  });
});

describe("initials and firstName", () => {
  it.each([
    ["Katie Patterson", "KP", "Katie"],
    ["Cher", "C", "Cher"],
    ["  mary  jo  van der berg ", "MB", "mary"],
    ["Émile Zola", "ÉZ", "Émile"],
  ])("handles %j", (name, expectedInitials, expectedFirst) => {
    expect(initials(name)).toBe(expectedInitials);
    expect(firstName(name)).toBe(expectedFirst);
  });

  it("falls back for an empty name", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("slipLabel", () => {
  it.each([
    ["Grandma Jo", "Grandma Jo"],
    ["Katie Patterson", "Katie"],
    ["  Uncle   Dev ", "Uncle Dev"],
    ["Bartholomew", "Bartholomew"],
    ["Maximilian-Alexander", "Maximilian-Alexander"],
  ])("writes %j as %j", (name, expected) => {
    expect(slipLabel(name)).toBe(expected);
  });
});
