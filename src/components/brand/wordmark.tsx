import Link from "next/link";

import { cn } from "@/lib/cn";

interface MarkProps {
  readonly className?: string;
}

/** The logo: a slip of paper with a pen stroke, on the green of the tablecloth. */
export function Mark({ className }: MarkProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("size-7", className)}>
      <rect width="32" height="32" rx="8" fill="#1b4d3e" />
      <g transform="rotate(-9 16 16)">
        <rect x="5.5" y="10.5" width="21" height="11" rx="1" fill="#fffdf7" />
        <path
          d="M9.5 17.2c1.6-2.6 2.6-2.7 3-.6.3 1.6 1.2 1.3 2.2-.3 1-1.6 1.8-1.4 2.2.2.3 1.2 1.2 1 2.4-.4.9-1 1.9-1 3.2-.1"
          fill="none"
          stroke="#1c2a52"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

interface WordmarkProps {
  readonly className?: string;
  /** Render as a link to the home page. */
  readonly linked?: boolean;
}

export function Wordmark({ className, linked = true }: WordmarkProps) {
  const content = (
    <>
      <Mark />
      <span className="text-lg font-semibold tracking-tight">Grab Bag</span>
    </>
  );
  const classes = cn("inline-flex items-center gap-2.5 text-ink", className);

  return linked ? (
    <Link href="/" className={cn(classes, "rounded-control")} aria-label="Grab Bag home">
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}
