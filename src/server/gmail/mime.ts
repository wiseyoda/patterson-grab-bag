import "server-only";

import { randomBytes } from "node:crypto";

import { normalizeEmail } from "@/domain/contact";

/**
 * Builds the RFC 5322 message the Gmail API expects.
 *
 * Every header value that comes from a person (names, the event name in the subject) is
 * stripped of line breaks before it is written, so nobody can smuggle an extra header such as
 * "Bcc:" into an invitation. Non-ASCII text is encoded as RFC 2047 words.
 */

export interface Mailbox {
  readonly address: string;
  readonly name?: string;
}

export interface OutgoingEmail {
  readonly from: Mailbox;
  readonly to: Mailbox;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const CRLF = "\r\n";

export function buildMimeMessage(email: OutgoingEmail, boundary = newBoundary()): string {
  return [
    `From: ${formatMailbox(email.from)}`,
    `To: ${formatMailbox(email.to)}`,
    `Subject: ${encodeHeaderText(email.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.html),
    `--${boundary}--`,
    "",
  ].join(CRLF);
}

/** The `raw` field of a Gmail `messages.send` request. */
export function toGmailRaw(mimeMessage: string): string {
  return Buffer.from(mimeMessage, "utf8").toString("base64url");
}

function newBoundary(): string {
  return `grab-bag-${randomBytes(12).toString("hex")}`;
}

function formatMailbox({ address, name }: Mailbox): string {
  const normalized = normalizeEmail(address);
  if (!normalized) throw new Error("Refusing to build an email with an invalid address");

  const displayName = name ? singleLine(name) : "";
  if (displayName === "") return normalized;
  return isPlainAscii(displayName)
    ? `"${displayName.replace(/(["\\])/g, "\\$1")}" <${normalized}>`
    : `${encodeHeaderText(displayName)} <${normalized}>`;
}

function singleLine(value: string): string {
  return value
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const isPlainAscii = (value: string): boolean => /^[\x20-\x7e]*$/.test(value);

/**
 * Header-safe text. ASCII passes through; anything else becomes one or more RFC 2047
 * "encoded words", each within the 75-character limit and never splitting a character.
 */
export function encodeHeaderText(value: string): string {
  const text = singleLine(value);
  if (isPlainAscii(text)) return text;

  const maxBytesPerWord = 45; // 45 bytes is 60 base64 characters, plus the 12 of "=?UTF-8?B??="
  const words: string[] = [];
  let chunk = "";
  for (const character of text) {
    if (Buffer.byteLength(chunk + character, "utf8") > maxBytesPerWord) {
      words.push(chunk);
      chunk = "";
    }
    chunk += character;
  }
  if (chunk !== "") words.push(chunk);

  return words
    .map((word) => `=?UTF-8?B?${Buffer.from(word, "utf8").toString("base64")}?=`)
    .join(`${CRLF} `);
}

/** Base64 in 76-character lines, as RFC 2045 requires. */
function base64Lines(content: string): string {
  const encoded = Buffer.from(content, "utf8").toString("base64");
  return (encoded.match(/.{1,76}/g) ?? []).join(CRLF);
}
