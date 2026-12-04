"use client";

import { RotateCcw, Shuffle } from "lucide-react";
import { useState } from "react";

import { drawAction, redrawAction, resetDrawAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LocalTime } from "@/components/ui/local-time";
import { useToast } from "@/components/ui/toast";
import { firstName, slipLabel } from "@/domain/contact";
import { describeDrawProblem } from "@/domain/draw-problem";
import { cn } from "@/lib/cn";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent } from "@/server/events";

type Confirming = "draw" | "redraw" | "reset" | null;

/** How many slips the picture shows before summarizing the rest as "and N more". */
const MAX_SLIPS = 16;

/**
 * The draw itself, on the same green tablecloth as the home page. Before the draw every name
 * lies face up; drawing turns the slips face down, which is the whole point: from here on nobody,
 * the organizer included, can see who has whom.
 */
export function DrawSection({ event }: { readonly event: OrganizerEvent }) {
  const [confirming, setConfirming] = useState<Confirming>(null);
  const toast = useToast();
  const close = (): void => {
    setConfirming(null);
  };

  const isDrawn = event.drawnAt !== null;
  const total = event.participants.length;
  const opened = event.participants.filter((person) => person.revealedAt !== null);
  const nameOf = new Map(event.participants.map((person) => [person.id, person.name]));
  const problem = event.drawProblem
    ? describeDrawProblem(event.drawProblem, (id) => nameOf.get(id) ?? "Someone")
    : null;

  const [draw, drawing] = useAction(drawAction.bind(null, event.adminToken), () => {
    toast.success("Names drawn");
    close();
  });
  const [redraw, redrawing] = useAction(redrawAction.bind(null, event.adminToken), (result) => {
    toast.success(
      result.kept === 0
        ? "Names redrawn"
        : `Names redrawn for ${result.redrawn}. ${result.kept} kept the name they'd seen.`,
    );
    close();
  });
  const [reset, resetting] = useAction(resetDrawAction.bind(null, event.adminToken), () => {
    toast.success("Draw reset. The list is open for changes again.");
    close();
  });

  return (
    <>
      <section
        id="draw"
        aria-labelledby="draw-heading"
        className="on-table relative flex flex-col gap-7 overflow-hidden rounded-panel p-6 sm:p-8"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_0%,var(--color-table-raised),transparent_70%)]"
        />

        {total > 0 ? (
          <ul aria-hidden="true" className="relative flex flex-wrap items-center gap-x-3 gap-y-3.5">
            {event.participants.slice(0, MAX_SLIPS).map((person, index) => (
              <li key={person.id}>
                <TableSlip
                  name={slipLabel(person.name)}
                  seed={person.id}
                  faceDown={isDrawn}
                  order={index}
                />
              </li>
            ))}
            {total > MAX_SLIPS ? (
              <li className="text-sm text-ink-soft">and {total - MAX_SLIPS} more</li>
            ) : null}
          </ul>
        ) : null}

        <div className="relative flex max-w-prose flex-col gap-2">
          <h2 id="draw-heading" className="text-2xl sm:text-3xl">
            {isDrawn
              ? "Names are drawn"
              : total === 0
                ? "The table is empty"
                : total === 1
                  ? "1 name on the table"
                  : `${total} names on the table`}
          </h2>
          <p className="text-ink-soft">
            {isDrawn ? (
              <>
                Nobody knows who has whom, including you. Drawn{" "}
                <LocalTime date={event.drawnAt} format="datetime" />.
              </>
            ) : (
              "Each person draws one name, never their own. Once drawn, the slips stay face down for everyone, you included."
            )}
          </p>
        </div>

        {!isDrawn && problem ? (
          <p role="status" className="relative max-w-prose rounded-control bg-surface px-4 py-3">
            {problem}
          </p>
        ) : null}

        <div className="relative flex flex-wrap gap-2.5">
          {isDrawn ? (
            <>
              <Button
                variant="secondary"
                icon={<Shuffle aria-hidden="true" className="size-4" />}
                onClick={() => {
                  setConfirming("redraw");
                }}
              >
                Redraw
              </Button>
              <Button
                variant="secondary"
                icon={<RotateCcw aria-hidden="true" className="size-4" />}
                onClick={() => {
                  setConfirming("reset");
                }}
              >
                Reset the draw
              </Button>
            </>
          ) : (
            <Button
              className="px-6"
              disabled={problem !== null}
              onClick={() => {
                setConfirming("draw");
              }}
            >
              Draw names
            </Button>
          )}
        </div>
      </section>

      {/* Outside the tablecloth, so the dialogs use the page's own colors like every other. */}
      <Dialog
        open={confirming === "draw"}
        onClose={close}
        title={`Draw names for ${total} people?`}
        description="After the draw, the list of people and who's kept apart are locked. You can still redraw, or reset the draw to make changes."
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Not yet
            </Button>
            <Button
              pending={drawing}
              onClick={() => {
                draw();
              }}
            >
              Draw names
            </Button>
          </>
        }
      />

      <Dialog
        open={confirming === "redraw"}
        onClose={close}
        title="Redraw names?"
        description={
          problem ??
          (opened.length === 0
            ? "Everyone gets a fresh draw. Their links stay the same, so nothing needs sending again."
            : `${listNames(opened.map((person) => firstName(person.name)))} ${opened.length === 1 ? "has" : "have"} already opened ${opened.length === 1 ? "a slip and keeps" : "their slips and keep"} the name they saw. The other ${total - opened.length} are drawn again. Links stay the same.`)
        }
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              disabled={problem !== null}
              pending={redrawing}
              onClick={() => {
                redraw();
              }}
            >
              Redraw
            </Button>
          </>
        }
      />

      <Dialog
        open={confirming === "reset"}
        onClose={close}
        title="Reset the draw?"
        description={
          opened.length === 0
            ? "Every match is thrown away and the list reopens, so you can add or remove people and draw again. Links stay the same."
            : `Every match is thrown away, including the ${opened.length === 1 ? "one" : opened.length} already opened by ${listNames(opened.map((person) => firstName(person.name)))}. Let them know the name they saw no longer counts.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              pending={resetting}
              onClick={() => {
                reset();
              }}
            >
              Reset the draw
            </Button>
          </>
        }
      />
    </>
  );
}

/** "Ada", "Ada and Ben", "Ada, Ben and Cy". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;
}

interface TableSlipProps {
  readonly name: string;
  /** Any stable string; decides the slip's tilt so it does not change between renders. */
  readonly seed: string;
  readonly faceDown: boolean;
  /** Position in the row, used to stagger the flip. */
  readonly order: number;
}

/** A slip that turns over when names are drawn. Both faces exist; CSS shows one. */
function TableSlip({ name, seed, faceDown, order }: TableSlipProps) {
  const tilt = tiltFor(seed);
  return (
    <span className="block perspective-midrange" style={{ rotate: `${tilt}deg` }}>
      <span
        className={cn(
          "relative block transition-transform duration-700 ease-settle transform-3d",
          faceDown && "rotate-x-180",
        )}
        style={{ transitionDelay: `${order * 45}ms` }}
      >
        <span className="slip px-[0.8em] pt-[0.3em] pb-[0.45em] text-2xl backface-hidden">
          {name}
        </span>
        <span className="slip slip-blank absolute inset-0 rotate-x-180 backface-hidden" />
      </span>
    </span>
  );
}

/** A small, stable tilt between -5 and 5 degrees derived from the seed. */
function tiltFor(seed: string): number {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 9973;
  return (hash % 11) - 5;
}
