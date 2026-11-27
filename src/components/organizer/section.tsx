import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

interface SectionProps {
  readonly id: string;
  readonly title: string;
  readonly description?: ReactNode;
  /** Controls shown level with the heading. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

/** A titled region of the organizer page. Sections are separated by space, not boxes. */
export function Section({ id, title, description, actions, children, className }: SectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("flex flex-col gap-5", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex max-w-prose flex-col gap-1.5">
          <h2 id={headingId} className="text-2xl">
            {title}
          </h2>
          {description ? <p className="text-ink-soft">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
