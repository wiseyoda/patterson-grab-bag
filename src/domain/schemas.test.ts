import { describe, expect, it } from "vitest";

import {
  eventDetailsSchema,
  fieldErrorsFrom,
  participantDetailsSchema,
  requiredEmailSchema,
  tokenSchema,
  wishlistSchema,
} from "./schemas";

describe("eventDetailsSchema", () => {
  it("normalizes a filled-in form", () => {
    const parsed = eventDetailsSchema.parse({
      name: "  Wolfe   Secret Santa\n2026 ",
      eventDate: "2026-12-24",
      budget: " $50 ",
      rules: "One gift.\r\n\r\nKeep it secret.  ",
    });

    expect(parsed).toEqual({
      name: "Wolfe Secret Santa 2026",
      eventDate: "2026-12-24",
      budget: "$50",
      rules: "One gift.\n\nKeep it secret.",
    });
  });

  it("turns blank optional fields into null", () => {
    const parsed = eventDetailsSchema.parse({
      name: "Office",
      eventDate: "",
      budget: " ",
      rules: "",
    });
    expect(parsed).toEqual({ name: "Office", eventDate: null, budget: null, rules: null });
  });

  it("reports one message per field", () => {
    const result = eventDetailsSchema.safeParse({
      name: "   ",
      eventDate: "2026-02-30",
      budget: "x".repeat(41),
      rules: "",
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrorsFrom(result.error)).toEqual({
      name: "A name is required.",
      eventDate: "Pick a valid date.",
      budget: "The budget can be at most 40 characters.",
    });
  });
});

describe("participantDetailsSchema", () => {
  it("normalizes contact details", () => {
    expect(
      participantDetailsSchema.parse({
        name: " Katie  Patterson ",
        email: " Katie@Example.com",
        phone: "(412)  555-0123",
      }),
    ).toEqual({ name: "Katie Patterson", email: "katie@example.com", phone: "(412) 555-0123" });
  });

  it("allows a name on its own", () => {
    expect(participantDetailsSchema.parse({ name: "Bill", email: "", phone: "" })).toEqual({
      name: "Bill",
      email: null,
      phone: null,
    });
  });

  it("rejects contact details that would not work", () => {
    const result = participantDetailsSchema.safeParse({
      name: "Bill",
      email: "bill@",
      phone: "abc",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrorsFrom(result.error)).toEqual({
      email: "That email address doesn't look right.",
      phone: "That phone number doesn't look right.",
    });
  });
});

describe("wishlistSchema", () => {
  it("keeps line breaks and strips other control characters", () => {
    expect(wishlistSchema.parse({ wishlist: "Books\u0000\r\nSocks, size 10\u0007" })).toEqual({
      wishlist: "Books\nSocks, size 10",
    });
  });

  it("enforces the length limit", () => {
    expect(wishlistSchema.safeParse({ wishlist: "x".repeat(1_001) }).success).toBe(false);
  });
});

describe("requiredEmailSchema", () => {
  it("needs an address", () => {
    expect(requiredEmailSchema.safeParse({ email: " " }).success).toBe(false);
    expect(requiredEmailSchema.parse({ email: "Me@Example.com" })).toEqual({
      email: "me@example.com",
    });
  });
});

describe("tokenSchema", () => {
  it("accepts both generations of token", () => {
    expect(tokenSchema.safeParse("936bcf92-3da9-40a5-b40a-8d41786f357a").success).toBe(true);
    expect(tokenSchema.safeParse("q7JrN0v3mXkP9sT2bYhW5cZ8dLfG1aVu").success).toBe(true);
  });

  it.each([
    "",
    "short",
    "has spaces in the middle of it ok",
    "../../etc/passwd-aaaaaaaaaa",
    "a".repeat(65),
  ])("rejects %j", (value) => {
    expect(tokenSchema.safeParse(value).success).toBe(false);
  });
});
