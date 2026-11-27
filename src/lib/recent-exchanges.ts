"use client";

import { useSyncExternalStore } from "react";

/**
 * Exchanges this browser has organized, remembered on this device only.
 *
 * An organizer link is the only way back to an exchange, and people lose links. Keeping the last
 * few in `localStorage` lets the home page offer them again. Nothing is sent anywhere; clearing
 * site data forgets them.
 */

export interface RecentExchange {
  readonly adminToken: string;
  readonly name: string;
}

const STORAGE_KEY = "grab-bag:exchanges";
const MAX_REMEMBERED = 6;
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cachedValue: readonly RecentExchange[] = [];
const EMPTY: readonly RecentExchange[] = [];

function isRecentExchange(value: unknown): value is RecentExchange {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as RecentExchange).adminToken === "string" &&
    typeof (value as RecentExchange).name === "string"
  );
}

function read(): readonly RecentExchange[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY; // Storage can be blocked (private browsing, strict settings).
  }
  // useSyncExternalStore needs the same reference back while nothing has changed.
  if (raw === cachedRaw) return cachedValue;

  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedValue = Array.isArray(parsed) ? parsed.filter(isRecentExchange) : EMPTY;
  } catch {
    cachedValue = EMPTY;
  }
  return cachedValue;
}

function write(exchanges: readonly RecentExchange[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(exchanges));
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useRecentExchanges(): readonly RecentExchange[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Moves an exchange to the top of the list, updating its name. */
export function rememberExchange(exchange: RecentExchange): void {
  const others = read().filter((item) => item.adminToken !== exchange.adminToken);
  write([exchange, ...others].slice(0, MAX_REMEMBERED));
}

export function forgetExchange(adminToken: string): void {
  write(read().filter((item) => item.adminToken !== adminToken));
}
