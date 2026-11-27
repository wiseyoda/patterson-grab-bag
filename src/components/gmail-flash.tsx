"use client";

import { useEffect } from "react";

import { useToast } from "@/components/ui/toast";

const OUTCOMES: Record<string, { readonly tone: "success" | "error"; readonly message: string }> = {
  "connected-and-sent": {
    tone: "success",
    message: "Gmail connected. We've emailed you this page's link for safekeeping.",
  },
  connected: { tone: "success", message: "Gmail connected" },
  cancelled: { tone: "error", message: "Gmail wasn't connected: the request was cancelled." },
  expired: { tone: "error", message: "That took too long, so Gmail wasn't connected. Try again." },
  "permission-missing": {
    tone: "error",
    message:
      "Gmail wasn't connected: permission to send email wasn't granted. Try again and leave that box ticked.",
  },
  error: { tone: "error", message: "Gmail couldn't be connected. Try again in a moment." },
};

/**
 * Reports how connecting Gmail went. The OAuth callback redirects back with `?gmail=<outcome>`;
 * this shows the matching message once and removes the parameter from the address bar.
 */
export function GmailFlash({ outcome }: { readonly outcome: string | undefined }) {
  const toast = useToast();

  useEffect(() => {
    if (outcome === undefined) return;
    // The address bar is the record of whether this has been said: an effect can run twice
    // (React does so on purpose in development), and the message should appear once.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("gmail")) return;
    url.searchParams.delete("gmail");
    window.history.replaceState(null, "", url);

    const known = OUTCOMES[outcome];
    if (known) toast[known.tone](known.message);
  }, [outcome, toast]);

  return null;
}
