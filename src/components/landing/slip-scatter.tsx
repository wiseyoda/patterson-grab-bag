import { Slip } from "@/components/brand/slip";

/**
 * The home page's picture: names on slips of paper, dropped on a green tablecloth. No hat.
 * Positions are percentages of the panel so the scatter holds its shape at any size.
 */
const SLIPS = [
  {
    name: "Grandma Jo",
    left: 6,
    top: 9,
    tilt: -9,
    size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]",
  },
  { name: "Mateo", left: 58, top: 5, tilt: 7, size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]" },
  { name: "Priya", left: 70, top: 33, tilt: -5, size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]" },
  { name: "Bill", left: 4, top: 44, tilt: 6, size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]" },
  {
    name: "Uncle Dev",
    left: 50,
    top: 74,
    tilt: 4,
    size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]",
  },
  { name: "Nora", left: 9, top: 77, tilt: -7, size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]" },
  { name: "Sam", left: 33, top: 61, tilt: 5, size: "text-[clamp(1.25rem,2.4cqw+0.7rem,2rem)]" },
  // The one that has just been drawn: larger, nearly level, on top of the others.
  { name: "Katie", left: 24, top: 36, tilt: -2, size: "text-[clamp(2.25rem,6cqw+1rem,4.25rem)]" },
] as const;

export function SlipScatter() {
  return (
    <div
      aria-hidden="true"
      className="@container relative aspect-[5/4] w-full overflow-hidden rounded-panel bg-table lg:aspect-[4/5] xl:aspect-square"
    >
      {/* A soft pool of light, as if from a lamp above the table. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_40%_45%,var(--color-table-raised),transparent_65%)]" />
      {SLIPS.map((slip, index) => (
        <Slip
          key={slip.name}
          name={slip.name}
          tilt={slip.tilt}
          className={`absolute animate-slip-drop ${slip.size}`}
          style={{
            left: `${slip.left}%`,
            top: `${slip.top}%`,
            animationDelay: `${120 + index * 90}ms`,
          }}
        />
      ))}
    </div>
  );
}
