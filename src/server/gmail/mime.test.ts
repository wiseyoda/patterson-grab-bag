import { describe, expect, it } from "vitest";

import { buildMimeMessage, encodeHeaderText, toGmailRaw, type OutgoingEmail } from "./mime";

const email: OutgoingEmail = {
  from: { address: "organizer@example.com" },
  to: { address: "Katie@Example.com", name: "Katie Patterson" },
  subject: "Your match for Wolfe Secret Santa is ready",
  text: "Hello Katie",
  html: "<p>Hello Katie</p>",
};

function decodePart(message: string, contentType: string): string {
  const [, afterHeader = ""] = message.split(`Content-Type: ${contentType}; charset=UTF-8`);
  const body = afterHeader.split("\r\n\r\n")[1]?.split("\r\n--")[0] ?? "";
  return Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8");
}

describe("buildMimeMessage", () => {
  it("writes a multipart message with both bodies", () => {
    const message = buildMimeMessage(email, "BOUNDARY");

    expect(message).toContain("From: organizer@example.com\r\n");
    expect(message).toContain('To: "Katie Patterson" <katie@example.com>\r\n');
    expect(message).toContain("Subject: Your match for Wolfe Secret Santa is ready\r\n");
    expect(message).toContain('Content-Type: multipart/alternative; boundary="BOUNDARY"');
    expect(message.endsWith("--BOUNDARY--\r\n")).toBe(true);
    expect(decodePart(message, "text/plain")).toBe("Hello Katie");
    expect(decodePart(message, "text/html")).toBe("<p>Hello Katie</p>");
  });

  it("cannot be tricked into adding headers", () => {
    const message = buildMimeMessage(
      {
        ...email,
        to: { address: "katie@example.com", name: 'Katie"\r\nBcc: everyone@example.com' },
        subject: "Hi\r\nBcc: everyone@example.com\r\n\r\nInjected body",
      },
      "BOUNDARY",
    );
    const headers = message.split("\r\n\r\n")[0] ?? "";

    expect(headers.split("\r\n")).toHaveLength(5);
    expect(headers).not.toMatch(/^Bcc:/m);
    expect(headers).toContain('To: "Katie\\" Bcc: everyone@example.com" <katie@example.com>');
    expect(headers).toContain("Subject: Hi Bcc: everyone@example.com Injected body");
  });

  it("refuses an address that is not an address", () => {
    expect(() =>
      buildMimeMessage({ ...email, to: { address: "katie@example.com\r\nBcc: x@example.com" } }),
    ).toThrow();
  });

  it("encodes names and subjects that are not ASCII", () => {
    const message = buildMimeMessage(
      { ...email, to: { address: "zoe@example.com", name: "Zoë Müller" }, subject: "Fête 🎁" },
      "BOUNDARY",
    );

    expect(message).toContain(`To: ${encodeHeaderText("Zoë Müller")} <zoe@example.com>`);
    expect(message).toContain(`Subject: ${encodeHeaderText("Fête 🎁")}`);
  });

  it("wraps long bodies at 76 characters", () => {
    const message = buildMimeMessage({ ...email, text: "x".repeat(500) }, "BOUNDARY");
    for (const line of message.split("\r\n")) expect(line.length).toBeLessThanOrEqual(76);
    expect(decodePart(message, "text/plain")).toBe("x".repeat(500));
  });

  it("uses a fresh boundary by default", () => {
    expect(buildMimeMessage(email)).not.toBe(buildMimeMessage(email));
  });
});

describe("encodeHeaderText", () => {
  it("leaves ASCII alone", () => {
    expect(encodeHeaderText("Plain subject")).toBe("Plain subject");
  });

  it("splits long text into words that decode back to the original", () => {
    const subject = "Señor Ångström's très long sujet 🎄🎁 ".repeat(4).trim();
    const encoded = encodeHeaderText(subject);
    const words = encoded.split("\r\n ");

    expect(words.length).toBeGreaterThan(1);
    for (const word of words) expect(word.length).toBeLessThanOrEqual(75);
    const decoded = words
      .map((word) => Buffer.from(word.slice("=?UTF-8?B?".length, -2), "base64").toString("utf8"))
      .join("");
    expect(decoded).toBe(subject);
  });
});

describe("toGmailRaw", () => {
  it("is URL-safe base64 of the message", () => {
    const raw = toGmailRaw("a?b>c\r\n");
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(raw, "base64url").toString("utf8")).toBe("a?b>c\r\n");
  });
});
