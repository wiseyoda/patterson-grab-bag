"use client";

import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties } from "react";

import { cn } from "@/lib/cn";

interface FoldingSlipProps {
  /** The name written inside, or `null` while the slip is still folded and unread. */
  readonly name: string | null;
  readonly open: boolean;
}

/** Height of one half of the slip. Unfolded, the slip is twice this tall. */
const HALF = "6.75rem";

/**
 * The slip of paper a participant unfolds to see who they drew.
 *
 * It is one sheet folded once: a lower half, which carries the name, and an upper half hinged
 * along the fold. Folded, the upper half lies face down over the name (not quite flat, as paper
 * never is). Opening swings it up and back on its hinge, the way paper actually unfolds, and the
 * page makes room above for it.
 *
 * The name is real text for assistive technology the moment it exists; the folding is visual.
 */
export function FoldingSlip({ name, open }: FoldingSlipProps) {
  const reduceMotion = useReducedMotion();
  const settle = reduceMotion
    ? { duration: 0 }
    : ({ type: "spring", stiffness: 90, damping: 15, mass: 0.9 } as const);

  return (
    <motion.div
      initial={false}
      // Room for the upper half to land in, so nothing above is covered. Folded, the slip sits
      // slightly askew, as dropped; it straightens when opened to be read.
      animate={{ paddingTop: open ? HALF : "0rem", rotate: open ? 0 : -2 }}
      transition={settle}
      className="w-full max-w-80"
    >
      <div className="relative perspective-distant" style={{ height: HALF }}>
        {/* One shadow for the whole sheet, so the halves do not cast shadows on each other. */}
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{ top: open ? `-${HALF}` : "0rem" }}
          transition={settle}
          className="absolute inset-x-0 bottom-0 rounded-slip shadow-slip"
        />

        {/* Lower half: the name. */}
        <div className="slip absolute inset-0 rounded-t-none px-4 whitespace-normal shadow-none">
          {name ? <WrittenName name={name} animate={!reduceMotion} /> : null}
        </div>

        {/* Upper half: hinged on its bottom edge, which is the fold. */}
        <motion.div
          initial={false}
          animate={{ rotateX: open ? 0 : -176 }}
          transition={settle}
          className="absolute inset-x-0 bottom-full origin-bottom transform-3d"
          style={{ height: HALF }}
        >
          {/* Inside face, seen once unfolded. */}
          <div className="slip absolute inset-0 items-end rounded-b-none bg-none! pb-3 text-[1.75rem] shadow-none backface-hidden">
            <span className="text-pen/70">You drew</span>
          </div>
          {/* Outside face, seen while folded. */}
          <div className="slip slip-outside absolute inset-0 rotate-x-180 rounded-b-none shadow-none backface-hidden" />
        </motion.div>

        {/* The crease, visible once the slip lies flat. */}
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-0 h-px bg-[rgb(60_50_30/0.16)] transition-opacity duration-500",
            open ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
    </motion.div>
  );
}

/** Handwriting sizes that keep any name on one or two comfortable lines. */
function sizeFor(name: string): string {
  if (name.length <= 8) return "text-[4rem]";
  if (name.length <= 13) return "text-[3.125rem]";
  if (name.length <= 24) return "text-[2.375rem]";
  return "text-[1.75rem]";
}

function WrittenName({ name, animate }: { readonly name: string; readonly animate: boolean }) {
  return (
    <span className="relative flex flex-col items-center gap-1 text-center">
      {/* Wiped in from the left, as if being written. The negative insets leave room for the
          pen strokes that reach outside the text box. */}
      <motion.span
        initial={animate ? { clipPath: "inset(-25% 110% -25% -10%)" } : false}
        animate={{ clipPath: "inset(-25% -10% -25% -10%)" }}
        transition={{ duration: 0.7, delay: 0.45, ease: "easeOut" }}
        className={cn("leading-[0.95] text-balance", sizeFor(name))}
      >
        {name}
      </motion.span>
      <svg
        aria-hidden="true"
        viewBox="0 0 200 12"
        preserveAspectRatio="none"
        className="h-2.5 w-[min(100%,11rem)]"
        // Always the light-mode berry: it is ink on white paper, whatever the page's theme.
        style={{ color: "#ad1f2c", "--stroke-length": 220 } as CSSProperties}
      >
        <path
          d="M4 7.5c28-4.5 58-5 92-3.5 34 1.5 66 2.5 100-.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeDasharray="220"
          className={animate ? "animate-draw-stroke [animation-delay:1.05s]" : undefined}
        />
      </svg>
    </span>
  );
}
