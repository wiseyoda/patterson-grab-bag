import "server-only";

import { firstName } from "@/domain/contact";
import { inviteMessage, inviteSubject, type InviteContext } from "@/domain/invite-message";
import { formatPlainDate } from "@/domain/plain-date";

/**
 * The two emails the app sends, each as a subject, a plain-text body and an HTML body.
 *
 * The HTML is written for mail clients, not browsers: tables for layout, inline styles, system
 * fonts, no images to block. Every value that came from a person is escaped before it is placed
 * in the markup.
 */

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const COLOR = {
  page: "#EEF3F0",
  panel: "#FFFFFF",
  ink: "#10231D",
  muted: "#52635C",
  rule: "#D5E0DA",
  spruce: "#1B4D3E",
} as const;

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The invitation a participant receives once names are drawn. */
export function renderInviteEmail(context: InviteContext): RenderedEmail {
  const details = [
    context.eventDate ? ["When", formatPlainDate(context.eventDate, "long")] : null,
    context.budget ? ["Budget", context.budget] : null,
  ].filter((row): row is [string, string] => row !== null);

  return {
    subject: inviteSubject(context.eventName),
    text: inviteMessage(context),
    html: layout({
      preheader: `Open your private link to see who you drew for ${context.eventName}.`,
      heading: `${firstName(context.participantName)}, you've drawn a name.`,
      paragraphs: [
        `Names have been drawn for ${context.eventName}. Open your private link to see who you're buying for, and leave a few gift hints for whoever drew you.`,
      ],
      details,
      button: { label: "See who you drew", href: context.link },
      footnote:
        "This link is yours alone. Anyone who has it can see your match, so keep it to yourself.",
    }),
  };
}

/** The organizer's own link, sent to them for safekeeping. */
export function renderOrganizerLinkEmail(input: {
  readonly eventName: string;
  readonly adminUrl: string;
}): RenderedEmail {
  const subject = `Your organizer link for ${input.eventName}`;
  const paragraphs = [
    `This is the link for managing ${input.eventName}: adding people, drawing names and sending invitations.`,
    "There are no accounts or passwords, so this link is the only way back in. Keep this email, and don't forward it: anyone with the link can manage the exchange.",
  ];

  return {
    subject,
    text: [...paragraphs, "", input.adminUrl].join("\n\n").replace(/\n{3,}/g, "\n\n"),
    html: layout({
      preheader: "Keep this email: the link is the only way back to your exchange.",
      heading: "Your organizer link",
      paragraphs,
      details: [],
      button: { label: "Open your exchange", href: input.adminUrl },
      footnote: null,
    }),
  };
}

interface LayoutContent {
  readonly preheader: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly details: readonly (readonly [label: string, value: string])[];
  readonly button: { readonly label: string; readonly href: string };
  readonly footnote: string | null;
}

function layout(content: LayoutContent): string {
  const href = escapeHtml(content.button.href);
  const paragraphs = content.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font:400 16px/1.55 ${FONT};color:${COLOR.ink};">${escapeHtml(paragraph)}</p>`,
    )
    .join("");
  const details =
    content.details.length === 0
      ? ""
      : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-top:1px solid ${COLOR.rule};width:100%;">${content.details
          .map(
            ([label, value]) =>
              `<tr><td style="padding:10px 16px 10px 0;border-bottom:1px solid ${COLOR.rule};font:400 14px/1.4 ${FONT};color:${COLOR.muted};white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:10px 0;border-bottom:1px solid ${COLOR.rule};font:500 15px/1.4 ${FONT};color:${COLOR.ink};width:100%;">${escapeHtml(value)}</td></tr>`,
          )
          .join("")}</table>`;
  const footnote = content.footnote
    ? `<p style="margin:24px 0 0;font:400 14px/1.5 ${FONT};color:${COLOR.muted};">${escapeHtml(content.footnote)}</p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(content.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 4px 16px;font:600 15px/1 ${FONT};color:${COLOR.spruce};letter-spacing:-0.01em;">Grab Bag</td></tr>
<tr><td style="background:${COLOR.panel};border:1px solid ${COLOR.rule};border-radius:14px;padding:32px 28px;">
<h1 style="margin:0 0 16px;font:600 24px/1.25 ${FONT};color:${COLOR.ink};letter-spacing:-0.02em;">${escapeHtml(content.heading)}</h1>
${paragraphs}${details}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${COLOR.spruce}" style="border-radius:10px;">
<a href="${href}" style="display:inline-block;padding:13px 22px;font:600 16px/1 ${FONT};color:#FFFFFF;text-decoration:none;border-radius:10px;">${escapeHtml(content.button.label)}</a>
</td></tr></table>
<p style="margin:20px 0 0;font:400 13px/1.5 ${FONT};color:${COLOR.muted};">If the button doesn't work, copy this link into your browser:<br><a href="${href}" style="color:${COLOR.spruce};word-break:break-all;">${href}</a></p>
${footnote}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
