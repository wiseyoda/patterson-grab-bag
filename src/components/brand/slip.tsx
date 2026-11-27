import type { CSSProperties } from "react";

import { cn } from "@/lib/cn";

interface SlipProps {
  readonly name: string;
  /** Degrees of rotation, as if it had been dropped on the table. */
  readonly tilt?: number;
  readonly className?: string;
  readonly style?: CSSProperties;
}

/**
 * A slip of notepaper with a name written on it in pen. Purely visual: wherever the name matters
 * it also appears as real text nearby, so slips are hidden from assistive technology by default
 * at the call site when decorative.
 */
export function Slip({ name, tilt = 0, className, style }: SlipProps) {
  return (
    <span
      className={cn("slip px-[0.9em] pt-[0.3em] pb-[0.45em] text-3xl", className)}
      style={{ rotate: `${tilt}deg`, "--slip-tilt": `${tilt}deg`, ...style } as CSSProperties}
    >
      {name}
    </span>
  );
}
