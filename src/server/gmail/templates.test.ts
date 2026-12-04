import { describe, expect, it } from "vitest";

import { inviteMessage } from "@/domain/invite-message";
import { parsePlainDate } from "@/domain/plain-date";

import { escapeHtml, renderInviteEmail, renderOrganizerLinkEmail } from "./templates";

const context = {
  participantName: "Katie Patterson",
  eventName: "Wolfe Secret Santa 2026",
  eventDate: parsePlainDate("2026-12-24"),
  budget: "$50",
  link: "https://example.com/reveal/abc",
};

describe("renderInviteEmail", () => {
  it("carries the same message in text and HTML", () => {
    const email = renderInviteEmail(context);

    expect(email.subject).toBe("Your match for Wolfe Secret Santa 2026 is ready");
    expect(email.text).toBe(inviteMessage(context));
    expect(email.html).toContain("Katie, you&#39;ve drawn a name.");
    expect(email.html).toContain("Thursday, December 24, 2026");
    expect(email.html).toContain("$50");
    expect(email.html.match(/href="https:\/\/example\.com\/reveal\/abc"/g)).toHaveLength(2);
  });

  it("omits the details table when there are no details", () => {
    const email = renderInviteEmail({ ...context, eventDate: null, budget: null });
    expect(email.html).not.toContain(">When<");
    expect(email.html).not.toContain(">Budget<");
  });

  it("escapes everything a person typed", () => {
    const email = renderInviteEmail({
      ...context,
      participantName: "<img src=x onerror=alert(1)>",
      eventName: `"><script>alert(1)</script>`,
      budget: "<b>lots</b>",
    });

    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img");
    expect(email.html).not.toContain("<b>lots</b>");
    expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});

describe("renderOrganizerLinkEmail", () => {
  it("explains that the link is the only way back", () => {
    const email = renderOrganizerLinkEmail({
      eventName: "Office Swap",
      adminUrl: "https://example.com/admin/token",
    });

    expect(email.subject).toBe("Your organizer link for Office Swap");
    expect(email.text).toContain("this link is the only way back in");
    expect(email.text.trim().endsWith("https://example.com/admin/token")).toBe(true);
    expect(email.html).toContain('href="https://example.com/admin/token"');
  });
});

describe("escapeHtml", () => {
  it("escapes the five significant characters", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
  });
});
