"use client";

import { Check, CircleAlert } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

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
  /** Reports that something they tried did not work, and why. */
  readonly error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const VISIBLE_MS: Record<ToastTone, number> = { success: 3_500, error: 7_000 };

/**
 * Brief confirmations in the corner of the screen. They live in an always-present live region,
 * so screen readers announce each one without focus moving.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const nextId = useRef(1);

  const show = useCallback((tone: ToastTone, message: string) => {
    const id = nextId.current++;
    // Keep at most three on screen; older ones make way.
    setToasts((current) => [...current.slice(-2), { id, tone, message }]);
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, VISIBLE_MS[tone]);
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

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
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
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}
