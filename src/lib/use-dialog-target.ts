"use client";

import { useState } from "react";

/**
 * State for a dialog that is about one item from a list (edit this person, send this link).
 *
 * The item is kept after the dialog closes so its content does not vanish mid-transition; only
 * `open` flips. Showing another item replaces it.
 */
export function useDialogTarget<T>() {
  const [target, setTarget] = useState<T | null>(null);
  const [open, setOpen] = useState(false);

  return {
    target,
    open,
    show: (next: T): void => {
      setTarget(next);
      setOpen(true);
    },
    hide: (): void => {
      setOpen(false);
    },
  } as const;
}
