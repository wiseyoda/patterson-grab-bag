"use client";

import { Check, CircleAlert, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/cn";

type ToastTone = "success" | "error";

interface ToastItem {
  readonly id: number;
  readonly tone: ToastTone;
  readonly message: string;
}

interface ToastApi {
  /** Confirms that something the person did has happened: "Link copied". */
  readonly success: (message: string) => void;
  /** Reports that something they tried did not work, and why. Stays until dismissed. */
  readonly error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Lets an open modal dialog take over showing the messages. Returns the way to give it back. */
type ClaimHost = (element: HTMLElement) => () => void;
const ToastHostContext = createContext<ClaimHost | null>(null);

/** A confirmation only repeats what the person just did, so it can leave by itself. */
const SUCCESS_VISIBLE_MS = 3_500;

/**
 * Short messages at the bottom of the screen. They live in an always-present live region, so
 * screen readers announce each one without focus moving.
 *
 * Confirmations fade after a few seconds. Errors do not: they can carry something the person
 * needs to act on (who an email could not be sent to), so they stay until dismissed.
 *
 * While a modal dialog is open the messages are rendered inside it. The browser makes everything
 * outside a modal dialog inert and paints it under the backdrop, so a message left out there
 * would be dimmed, unclickable and, on a phone, hidden behind the sheet.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  // Open dialogs, oldest first. The newest is on top, so that is where messages go.
  const [hosts, setHosts] = useState<readonly HTMLElement[]>([]);
  const nextId = useRef(1);

  const claimHost = useCallback<ClaimHost>((element) => {
    setHosts((current) => [...current, element]);
    return () => {
      setHosts((current) => current.filter((host) => host !== element));
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (tone: ToastTone, message: string) => {
      const id = nextId.current++;
      // Keep at most three on screen; older ones make way.
      setToasts((current) => [...current.slice(-2), { id, tone, message }]);
      if (tone === "success") {
        setTimeout(() => {
          dismiss(id);
        }, SUCCESS_VISIBLE_MS);
      }
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => {
        show("success", message);
      },
      error: (message) => {
        show("error", message);
      },
    }),
    [show],
  );

  const host = hosts.at(-1);
  const viewport = (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 p-4",
        // Inside a dialog the bottom of the screen belongs to its buttons, so messages go on top.
        host
          ? "top-0 pt-[max(1rem,env(safe-area-inset-top))]"
          : "bottom-0 pb-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            "pointer-events-auto flex max-w-md animate-toast-in items-start gap-2.5 rounded-control px-4 py-3 text-[0.9375rem] font-medium shadow-dialog",
            toast.tone === "success" ? "bg-ink text-paper" : "bg-berry text-on-accent",
          )}
        >
          {toast.tone === "success" ? (
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          )}
          <span>{toast.message}</span>
          {toast.tone === "error" ? (
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => {
                dismiss(toast.id);
              }}
              className="-my-1.5 -mr-2 ml-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-control opacity-80 transition-opacity hover:opacity-100"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      <ToastHostContext.Provider value={claimHost}>
        {children}
        {host ? createPortal(viewport, host) : viewport}
      </ToastHostContext.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}

/** Shows messages inside `dialog` for as long as it is open. Used by `Dialog`. */
export function useToastHost(dialog: RefObject<HTMLElement | null>, open: boolean): void {
  const claimHost = useContext(ToastHostContext);

  useEffect(() => {
    if (!open || !claimHost || !dialog.current) return;
    return claimHost(dialog.current);
  }, [open, claimHost, dialog]);
}
