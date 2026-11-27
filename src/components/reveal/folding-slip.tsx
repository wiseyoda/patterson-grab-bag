import type { CSSProperties } from "react";

import { cn } from "@/lib/cn";

interface FoldingSlipProps {
  /** The name written inside, or `null` while the slip is still folded and unread. */
  readonly name: string | null;
  readonly open: boolean;
}

/** Height of one half of the slip. Unfolded, the slip is twice this tall. */
const HALF = "6.75rem";

/** How long the slip takes to fold or unfold. Matches the duration in `SPRING`. */
export const FOLD_DURATION_MS = 900;

/** Every moving part of the slip shares one spring, so the sheet moves as a single object. */
const SPRING = "duration-[900ms] ease-unfold";

/**
 * The slip of paper a participant unfolds to see who they drew.
 *
 * It is one sheet folded once: a lower half, which carries the name, and an upper half hinged
 * along the fold. Folded, the upper half lies face down over the name (not quite flat, as paper
 * never is). Opening swings it up and back on its hinge, the way paper actually unfolds, and the
 * page makes room above for it.
 *
 * The motion is plain CSS transitions on a spring-shaped easing curve, so it costs no JavaScript
 * and is switched off with everything else under `prefers-reduced-motion`. The name is real text
 * for assistive technology the moment it exists; the folding is purely visual.
 */
export function FoldingSlip({ name, open }: FoldingSlipProps) {
  return (
    <div
      // Room for the upper half to land in, so nothing above is covered. Folded, the slip sits
      // slightly askew, as dropped; it straightens when opened to be read.
      className={cn("w-full max-w-80 transition-[padding-top,rotate]", SPRING)}
      style={{ paddingTop: open ? HALF : "0rem", rotate: open ? "0deg" : "-2deg" }}
    >
      <div className="relative perspective-distant" style={{ height: HALF }}>
        {/* One shadow for the whole sheet, so the halves do not cast shadows on each other. */}
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 bottom-0 rounded-slip shadow-slip transition-[top]",
            SPRING,
          )}
          style={{ top: open ? `-${HALF}` : "0rem" }}
        />

        {/* Lower half: the name. Out of reach of everything but eyes until the slip is open. */}
        <div
          inert={!open}
          className="slip absolute inset-0 rounded-t-none px-4 whitespace-normal shadow-none"
        >
          {name ? <WrittenName name={name} /> : null}
        </div>

        {/* Upper half: hinged on its bottom edge, which is the fold. */}
        <div
          className={cn(
            "absolute inset-x-0 bottom-full origin-bottom transition-transform transform-3d",
            SPRING,
          )}
          style={{ height: HALF, transform: `rotateX(${open ? 0 : -176}deg)` }}
        >
          {/* Inside face, seen once unfolded. */}
          <div className="slip absolute inset-0 items-end rounded-b-none bg-none! pb-3 text-[1.75rem] shadow-none backface-hidden">
            <span className="text-pen/70">You drew</span>
          </div>
          {/* Outside face, seen while folded. */}
          <div className="slip slip-outside absolute inset-0 rotate-x-180 rounded-b-none shadow-none backface-hidden" />
        </div>

        {/* The crease, visible once the slip lies flat. */}
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-0 h-px bg-[rgb(60_50_30/0.16)] transition-opacity duration-500",
            open ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
    </div>
  );
}

/** Handwriting sizes that keep any name on one or two comfortable lines. */
function sizeFor(name: string): string {
  if (name.length <= 8) return "text-[4rem]";
  if (name.length <= 13) return "text-[3.125rem]";
  if (name.length <= 24) return "text-[2.375rem]";
  return "text-[1.75rem]";
}

/**
 * The name, wiped in from the left as if being written, then underlined. Both animations run
 * once, when the name first arrives from the server, which is the moment the slip opens.
 */
function WrittenName({ name }: { readonly name: string }) {
  return (
    <span className="relative flex flex-col items-center gap-1 text-center">
      <span className={cn("animate-write-in leading-[0.95] text-balance", sizeFor(name))}>
        {name}
      </span>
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
          className="animate-draw-stroke [animation-delay:1.05s]"
        />
      </svg>
    </span>
  );
}
