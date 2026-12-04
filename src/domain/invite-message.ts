/**
 * The words an organizer sends along with a participant's private link, and the `sms:` and
 * `mailto:` links that pre-fill them. Plain text only: this goes into Messages, WhatsApp and
 * whatever mail app the organizer uses.
 */
import { firstName, phoneForLink } from "./contact";
import { formatPlainDate, type PlainDate } from "./plain-date";

export interface InviteContext {
  readonly participantName: string;
  readonly eventName: string;
  readonly eventDate: PlainDate | null;
  readonly budget: string | null;
  /** The participant's private link. */
  readonly link: string;
}

export function inviteSubject(eventName: string): string {
  return `Your match for ${eventName} is ready`;
}

export function inviteMessage(context: InviteContext): string {
  const details = [
    context.eventDate ? formatPlainDate(context.eventDate, "long") : null,
    context.budget ? `budget ${context.budget}` : null,
  ].filter((detail): detail is string => detail !== null);
  const detailLine = details.length > 0 ? ` (${details.join(", ")})` : "";

  return [
    `Hi ${firstName(context.participantName)}! Names have been drawn for ${context.eventName}${detailLine}.`,
    "",
    "Open your private link to see who you're buying for, and leave a few gift hints for whoever drew you:",
    context.link,
    "",
    "The link is yours alone, so keep it to yourself.",
  ].join("\n");
}

/** Opens the device's messaging app with the invitation typed out, ready to send. */
export function smsHref(phone: string, context: InviteContext): string {
  // "?&body=" is the one spelling that both iOS and Android accept.
  return `sms:${phoneForLink(phone)}?&body=${encodeURIComponent(inviteMessage(context))}`;
}

/** Opens the device's mail app with the invitation drafted. Works without connecting Gmail. */
export function mailtoHref(email: string, context: InviteContext): string {
  const query = new URLSearchParams({
    subject: inviteSubject(context.eventName),
    body: inviteMessage(context),
  });
  // URLSearchParams encodes spaces as "+", which mail clients show literally.
  return `mailto:${encodeURIComponent(email)}?${query.toString().replace(/\+/g, "%20")}`;
}
