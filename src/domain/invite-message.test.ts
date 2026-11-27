import { describe, expect, it } from "vitest";

import {
  inviteMessage,
  inviteSubject,
  mailtoHref,
  smsHref,
  type InviteContext,
} from "./invite-message";
import { parsePlainDate } from "./plain-date";

const context: InviteContext = {
  participantName: "Katie Patterson",
  eventName: "Wolfe Secret Santa 2026",
  eventDate: parsePlainDate("2026-12-24"),
  budget: "$50",
  link: "https://example.com/reveal/abc",
};

describe("inviteMessage", () => {
  it("greets by first name and includes the details and the link", () => {
    expect(inviteMessage(context)).toBe(
      [
        "Hi Katie! Names have been drawn for Wolfe Secret Santa 2026 (Thursday, December 24, 2026, budget $50).",
        "",
        "Open your private link to see who you're buying for, and leave a few gift hints for whoever drew you:",
        "https://example.com/reveal/abc",
        "",
        "The link is yours alone, so keep it to yourself.",
      ].join("\n"),
    );
  });

  it("leaves out details the organizer did not set", () => {
    const message = inviteMessage({ ...context, eventDate: null, budget: null });
    expect(message.split("\n")[0]).toBe(
      "Hi Katie! Names have been drawn for Wolfe Secret Santa 2026.",
    );
  });
});

describe("smsHref", () => {
  it("pre-fills the message for the participant's number", () => {
    const href = smsHref("(412) 555-0139", context);
    expect(href.startsWith("sms:4125550139?&body=Hi%20Katie!")).toBe(true);
    expect(decodeURIComponent(href.split("body=")[1] ?? "")).toBe(inviteMessage(context));
  });
});

describe("mailtoHref", () => {
  it("drafts an email with a subject and body", () => {
    const href = mailtoHref("katie@example.com", context);
    const url = new URL(href);

    expect(url.protocol).toBe("mailto:");
    expect(decodeURIComponent(url.pathname)).toBe("katie@example.com");
    expect(url.searchParams.get("subject")).toBe(inviteSubject(context.eventName));
    expect(url.searchParams.get("body")).toBe(inviteMessage(context));
    expect(href).not.toContain("+");
  });
});
