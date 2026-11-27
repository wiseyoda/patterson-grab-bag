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
  /** The message area of the dialog this is shown in, or `null` for the page. */
  readonly dialog: HTMLElement | null;
}

interface ToastApi {
  /** Confirms that something the person did has happened: "Link copied". */
  readonly success: (message: string) => void;
  /** Reports that something they tried did not work, and why. Stays until dismissed. */
  readonly error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Registers an open dialog's message area. Returns the function that withdraws it. */
type OfferDialog = (messageArea: HTMLElement) => () => void;
const DialogMessagesContext = createContext<OfferDialog | null>(null);

/** A confirmation only repeats what the person just did, so it can leave by itself. */
const SUCCESS_VISIBLE_MS = 3_500;
const MAX_CONFIRMATIONS = 3;

/**
 * Short messages, announced by screen readers without focus moving.
 *
 * **Confirmations** ("Link copied") appear at the bottom of the page and fade after a few
 * seconds.
 *
 * **Errors** stay until dismissed, because they can carry something to act on, and they appear
 * where the person is looking. Raised while a dialog is open, an error is shown inside that
 * dialog, above its content: the browser makes everything outside a modal dialog inert and
 * paints it under the backdrop, so on the page it would be dimmed, impossible to dismiss and,
 * on a phone, hidden behind the sheet. Confirmations do not follow errors into the dialog
 * because nearly all of them are raised by the same action that closes it.
 *
 * Every message area is a live region that exists before anything is put in it, and a message
 * is put in one of them and left there, which is what lets assistive technology announce it
 * once. The one exception is an error whose dialog is closed while it is still showing: it
 * moves to the page instead of vanishing with the dialog.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  // Message areas of the open dialogs, oldest first. Read when a message is raised, never while
  // rendering, so a ref and not state.
  const openDialogs = useRef<readonly HTMLElement[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (tone: ToastTone, message: string) => {
      const id = nextId.current++;
      const dialog = tone === "error" ? (openDialogs.current.at(-1) ?? null) : null;
      setToasts((current) => {
        // The same failure, again, in the same place: saying it twice adds nothing, and a
        // person retrying on a dead connection would otherwise bury the page in copies.
        const alreadySaid = current.some(
          (toast) => toast.tone === "error" && toast.message === message && toast.dialog === dialog,
        );
        if (tone === "error" && alreadySaid) return current;

        const next = [...current, { id, tone, message, dialog }];
        // Older confirmations make way for newer ones. An error is never pushed out.
        const confirmations = next.filter((toast) => toast.tone === "success");
        const surplus = new Set(
          confirmations.slice(0, -MAX_CONFIRMATIONS).map((toast) => toast.id),
        );
        return next.filter((toast) => !surplus.has(toast.id));
      });
      if (tone === "success") {
        setTimeout(() => {
          dismiss(id);
        }, SUCCESS_VISIBLE_MS);
      }
    },
    [dismiss],
  );

  const offerDialog = useCallback<OfferDialog>((messageArea) => {
    openDialogs.current = [...openDialogs.current, messageArea];
    return () => {
      openDialogs.current = openDialogs.current.filter((area) => area !== messageArea);
      // A dialog closed with an error still showing: keep the error, on the page.
      setToasts((current) =>
        current.map((toast) => (toast.dialog === messageArea ? { ...toast, dialog: null } : toast)),
      );
    };
  }, []);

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

  const dialogsWithMessages = [
    ...new Set(toasts.flatMap((toast) => (toast.dialog ? [toast.dialog] : []))),
  ];

  return (
    <ToastContext.Provider value={api}>
      <DialogMessagesContext.Provider value={offerDialog}>
        {children}
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {toasts
            .filter((toast) => toast.dialog === null)
            .map((toast) => (
              <Toast key={toast.id} toast={toast} onDismiss={dismiss} className="max-w-md" />
            ))}
        </div>
        {dialogsWithMessages.map((messageArea, index) =>
          createPortal(
            toasts
              .filter((toast) => toast.dialog === messageArea)
              .map((toast) => (
                <Toast key={toast.id} toast={toast} onDismiss={dismiss} className="shadow-none" />
              )),
            messageArea,
            index,
          ),
        )}
      </DialogMessagesContext.Provider>
    </ToastContext.Provider>
  );
}

interface ToastProps {
  readonly toast: ToastItem;
  readonly onDismiss: (id: number) => void;
  readonly className?: string;
}

function Toast({ toast, onDismiss, className }: ToastProps) {
  const isError = toast.tone === "error";
  return (
    <div
      className={cn(
        "pointer-events-auto flex animate-toast-in items-start gap-2.5 rounded-control px-4 py-3 text-[0.9375rem] font-medium shadow-dialog",
        isError ? "bg-berry text-on-accent" : "bg-ink text-paper",
        className,
      )}
    >
      {isError ? (
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : (
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      )}
      <span className="grow">{toast.message}</span>
      {isError ? (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            onDismiss(toast.id);
          }}
          className="-my-1.5 -mr-2 ml-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-control opacity-80 transition-opacity hover:opacity-100"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}

/**
 * Makes `messageArea` the place errors appear for as long as its dialog is open. Used by
 * `Dialog`; the element should be an empty live region inside the dialog.
 */
export function useDialogMessages(messageArea: RefObject<HTMLElement | null>, open: boolean): void {
  const offerDialog = useContext(DialogMessagesContext);

  useEffect(() => {
    if (!open || !offerDialog || !messageArea.current) return;
    return offerDialog(messageArea.current);
  }, [open, offerDialog, messageArea]);
}
