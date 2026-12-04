"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { rememberExchange } from "@/lib/recent-exchanges";

interface OrganizerPageEffectsProps {
  readonly adminToken: string;
  readonly name: string;
  /** Poll for updates (who has opened their slip) while the page is visible. */
  readonly live: boolean;
}

const REFRESH_EVERY_MS = 20_000;

/** Side effects of having the organizer page open. Renders nothing. */
export function OrganizerPageEffects({ adminToken, name, live }: OrganizerPageEffectsProps) {
  const router = useRouter();

  // Remember this exchange on this device, so the home page can offer the way back.
  useEffect(() => {
    rememberExchange({ adminToken, name });
  }, [adminToken, name]);

  // Tidy the address bar: "?new=1" has done its job and should not end up in a bookmark.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("new")) {
      url.searchParams.delete("new");
      window.history.replaceState(null, "", url);
    }
  }, []);

  // Once names are drawn, keep the "opened" marks current without a manual reload.
  useEffect(() => {
    if (!live) return;
    const refreshIfVisible = (): void => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refreshIfVisible, REFRESH_EVERY_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [live, router]);

  return null;
}
