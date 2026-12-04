/**
 * Turns a pasted list of people into roster entries.
 *
 * People paste from spreadsheets (tabs), CSV exports (commas), email "To" lines
 * ("Katie <katie@example.com>") and plain notes, so the parser looks at what each piece of a
 * line *is* rather than which column it sits in: an email is an email wherever it appears, a
 * run of digits is a phone number, and the first thing left over is the name.
 */
import { normalizeEmail, normalizePhone } from "./contact";
import { LIMITS } from "./limits";

export interface RosterEntry {
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
}

export interface RosterNotice {
  /** 1-based line number in the pasted text. */
  readonly line: number;
  readonly message: string;
}

export interface ParsedRoster {
  readonly entries: readonly RosterEntry[];
  /** Lines that were skipped or only partly understood, for the organizer to review. */
  readonly notices: readonly RosterNotice[];
}

const HEADER_WORDS = new Set([
  "name",
  "names",
  "full name",
  "participant",
  "participants",
  "person",
  "phone",
  "phone number",
  "mobile",
  "cell",
  "email",
  "e-mail",
  "email address",
]);

// Anything with an "@" in it is an attempt at an email address, complete or not. It is never
// part of a name.
const EMAIL_LIKE = /[^\s<>,;]*@[^\s<>,;]*/;
const TRAILING_PHONE = /^(.*?\S)\s+(\+?[\d(][\d\s().-]{5,}\d)$/;

export function parseRoster(text: string): ParsedRoster {
  const entries: RosterEntry[] = [];
  const notices: RosterNotice[] = [];
  const seenNames = new Set<string>();
  let sawContent = false;

  for (const [index, rawLine] of text.split(/\r\n?|\n/).entries()) {
    const line = index + 1;
    if (rawLine.trim() === "") continue;

    const cells = splitCells(rawLine);
    const isFirstContentLine = !sawContent;
    sawContent = true;
    if (isFirstContentLine && cells.every((cell) => HEADER_WORDS.has(cell.toLowerCase()))) {
      continue;
    }

    const parsed = parseLine(rawLine);
    if (parsed.badEmail) {
      notices.push({ line, message: `"${parsed.badEmail}" doesn't look like an email address.` });
    }
    if (!parsed.name) {
      notices.push({ line, message: "No name on this line, so it was skipped." });
      continue;
    }
    if (parsed.name.length > LIMITS.participantName) {
      notices.push({
        line,
        message: `That name is longer than ${LIMITS.participantName} characters, so it was skipped.`,
      });
      continue;
    }
    const nameKey = parsed.name.toLowerCase();
    if (seenNames.has(nameKey)) {
      notices.push({ line, message: `${parsed.name} is listed more than once.` });
      continue;
    }
    seenNames.add(nameKey);
    entries.push({ name: parsed.name, email: parsed.email, phone: parsed.phone });
  }

  return { entries, notices };
}

interface ParsedLine {
  name: string | null;
  email: string | null;
  phone: string | null;
  /** Text that contained an "@" but is not a usable address. */
  badEmail: string | null;
}

function parseLine(rawLine: string): ParsedLine {
  let rest = rawLine;
  let email: string | null = null;
  let badEmail: string | null = null;

  const emailMatch = EMAIL_LIKE.exec(rest);
  if (emailMatch) {
    email = normalizeEmail(emailMatch[0]);
    if (!email) badEmail = emailMatch[0];
    // Remove the address along with any "<…>" or "(…)" wrapped around it.
    rest = rest.replace(emailMatch[0], " ").replace(/[<(]\s*[>)]/g, " ");
  }

  let name: string | null = null;
  let phone: string | null = null;
  for (const cell of splitCells(rest)) {
    const asPhone = normalizePhone(cell);
    if (asPhone && phone === null) {
      phone = asPhone;
      continue;
    }
    if (name !== null) continue;
    // "Bill Wolfe 412-555-0123": a name with a phone number typed straight after it.
    const trailing = phone === null ? TRAILING_PHONE.exec(cell) : null;
    const trailingPhone = trailing?.[2] ? normalizePhone(trailing[2]) : null;
    if (trailing?.[1] && trailingPhone) {
      name = tidyName(trailing[1]);
      phone = trailingPhone;
    } else {
      name = tidyName(cell);
    }
  }

  return { name: name === "" ? null : name, email, phone, badEmail };
}

/** Splits a line into cells on tabs, else commas or semicolons, else runs of two or more spaces. */
function splitCells(line: string): string[] {
  const separator = line.includes("\t") ? /\t/ : /[,;]/.test(line) ? /[,;]/ : /\s{2,}/;
  return line
    .split(separator)
    .map((cell) => cell.trim())
    .filter((cell) => cell !== "");
}

function tidyName(value: string): string {
  return value
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
