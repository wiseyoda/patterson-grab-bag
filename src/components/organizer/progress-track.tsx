import { LocalTime } from "@/components/ui/local-time";
import { MIN_PARTICIPANTS } from "@/domain/assignment";
import { cn } from "@/lib/cn";
import type { OrganizerEvent } from "@/server/events";
import type { ReactNode } from "react";

interface Step {
  readonly label: string;
  readonly detail: ReactNode;
  /** 0 to 1: how far along this step is. */
  readonly progress: number;
}

/**
 * The four stages of an exchange, with where this one has got to. A real sequence, so it is an
 * ordered list; each bar fills as its stage completes.
 */
export function ProgressTrack({ event }: { readonly event: OrganizerEvent }) {
  const total = event.participants.length;
  const isDrawn = event.drawnAt !== null;
  const opened = event.participants.filter((person) => person.revealedAt !== null).length;
  // Someone who opened their slip evidently received their link, however it reached them.
  const sent = event.participants.filter(
    (person) => person.invitedAt !== null || person.revealedAt !== null,
  ).length;
  const share = (count: number): number => (total === 0 ? 0 : count / total);

  const steps: readonly Step[] = [
    {
      label: "Add people",
      detail: total === 1 ? "1 person" : `${total} people`,
      progress: Math.min(total / MIN_PARTICIPANTS, 1),
    },
    {
      label: "Draw names",
      detail: event.drawnAt ? (
        <>
          Drawn <LocalTime date={event.drawnAt} />
        </>
      ) : total >= MIN_PARTICIPANTS ? (
        "Ready when you are"
      ) : (
        `Needs ${MIN_PARTICIPANTS} or more`
      ),
      progress: isDrawn ? 1 : 0,
    },
    {
      label: "Send links",
      detail: isDrawn ? `${sent} of ${total} sent` : "After the draw",
      progress: isDrawn ? share(sent) : 0,
    },
    {
      label: "Slips opened",
      detail: isDrawn ? `${opened} of ${total} opened` : "After the draw",
      progress: isDrawn ? share(opened) : 0,
    },
  ];
  const currentIndex = steps.findIndex((step) => step.progress < 1);

  return (
    <ol aria-label="Progress" className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4">
      {steps.map((step, index) => (
        <li
          key={step.label}
          aria-current={index === currentIndex ? "step" : undefined}
          className="flex flex-col gap-2"
        >
          <div className="h-1 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500 ease-settle"
              style={{ width: `${Math.round(step.progress * 100)}%` }}
            />
          </div>
          <div className="flex flex-col">
            <span
              className={cn(
                "text-sm font-medium",
                index > currentIndex && currentIndex !== -1 ? "text-ink-faint" : "text-ink",
              )}
            >
              {step.label}
            </span>
            <span className="text-sm text-ink-faint tabular">{step.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
