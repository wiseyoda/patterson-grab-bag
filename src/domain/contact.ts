/**
 * Email addresses and phone numbers as people actually type them.
 *
 * Validation here is deliberately modest. The only real proof an address works is a delivered
 * message, so the goal is to catch typos and block header injection, not to implement RFC 5322.
 */

/** Longest address a mail server has to accept (RFC 5321). */
const MAX_EMAIL_LENGTH = 254;

// One "@", no whitespace or control characters, and a dot somewhere in the domain.
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

/** Trims and lower-cases an address. Returns `null` if it does not look deliverable. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH) return null;
  return EMAIL.test(email) ? email : null;
}

/**
 * Tidies a phone number for display and for `sms:` links: collapses whitespace and checks it
 * has a plausible number of digits. Formatting characters the person typed are kept, because
 * "(412) 555-0123" reads better than "4125550123" and both work in a link.
 */
export function normalizePhone(input: string): string | null {
  const phone = input.trim().replace(/\s+/g, " ");
  if (!/^\+?[\d\s().-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? phone : null;
}

/** The digits-only form used inside `sms:` and `tel:` links, keeping a leading "+". */
export function phoneForLink(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return phone.trim().startsWith("+") ? `+${digits}` : digits;
}

/** Up to two initials for an avatar: "Katie Patterson" gives "KP", "Cher" gives "C". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return [first, last].map((word) => (word ? firstCharacter(word).toUpperCase() : "")).join("");
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The first character as a reader sees it, so accents and emoji are never cut in half. */
function firstCharacter(word: string): string {
  for (const { segment } of graphemes.segment(word)) return segment;
  return "";
}

/** First name for greetings: "Katie Patterson" gives "Katie". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * What to write on a small slip of paper: the whole name if it is short ("Grandma Jo"),
 * otherwise just the first name ("Katie" for "Katie Patterson").
 */
export function slipLabel(name: string): string {
  const tidy = name.trim().replace(/\s+/g, " ");
  return tidy.length <= 12 ? tidy : firstName(tidy);
}
