"use client";

import { useSyncExternalStore } from "react";

const subscribe = (): (() => void) => () => undefined;

/**
 * False while rendering on the server and during hydration, true afterwards.
 *
 * Anything that depends on the viewer's device (their time zone, whether the browser can share)
 * has to render the same on the server and on first paint, then switch. This is the supported
 * way to do that without a hydration mismatch.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
