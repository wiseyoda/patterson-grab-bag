"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

import { useDialogMessages } from "./toast";

export interface DialogProps {
  readonly open: boolean;
  /** Called when the person dismisses the dialog: Escape, the close button, or the backdrop. */
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  /** Buttons, right-aligned on wide screens and stacked on phones. */
  readonly footer?: ReactNode;
  readonly className?: string;
}

/** How long the closing transition in globals.css takes; content stays mounted for it. */
const CLOSE_TRANSITION_MS = 250;

/**
 * A modal dialog built on the native `<dialog>` element, which supplies the focus trap, the
 * inert page behind it, Escape handling and top-layer stacking. On phones it is a bottom sheet.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  useDialogMessages(messages, open);
  const titleId = useId();
  const descriptionId = useId();
  // Keep the content rendered while the dialog fades out, then drop it so forms reset.
  const [contentMounted, setContentMounted] = useState(open);
  if (open && !contentMounted) setContentMounted(true);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.open) dialog.close();
    const timer = setTimeout(() => {
      setContentMounted(false);
    }, CLOSE_TRANSITION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={cn("dialog", className)}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Let React state drive closing, so the open prop stays the single source of truth.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click that lands on the dialog element itself is a click on the backdrop.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {/*
        Errors raised while the dialog is open are shown here (see `ToastProvider`). In the flow
        of the panel, so a message never covers the title or the close button, and pinned to
        its top edge, so it stays in view when the content is long enough to scroll.
      */}
      <div
        ref={messages}
        role="status"
        aria-live="polite"
        className="sticky top-0 z-10 flex flex-col gap-2 px-4 pt-4 empty:p-0"
      />
      {contentMounted ? (
        <div className="flex flex-col gap-5 p-6">
          <header className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h2 id={titleId} className="text-xl">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="text-[0.9375rem] text-ink-soft">
                  {description}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mt-1 -mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-control text-ink-faint transition-colors hover:bg-sunken hover:text-ink"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </header>
          {children}
          {footer ? (
            <footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {footer}
            </footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
