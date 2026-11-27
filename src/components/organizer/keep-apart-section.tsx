"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { addExclusionAction, removeExclusionAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent } from "@/server/events";

import { Section } from "./section";

/**
 * Pairs who must not draw each other. Editable until names are drawn; after that it is a
 * read-only record of the rules the draw followed.
 */
export function KeepApartSection({ event }: { readonly event: OrganizerEvent }) {
  const isDrawn = event.drawnAt !== null;
  const nameOf = new Map(event.participants.map((person) => [person.id, person.name]));
  const pairs = event.exclusions.map((exclusion) => ({
    id: exclusion.id,
    label: `${nameOf.get(exclusion.participantAId) ?? "?"} and ${nameOf.get(exclusion.participantBId) ?? "?"}`,
  }));

  const [remove, removing] = useAction(removeExclusionAction.bind(null, event.adminToken));

  // Nothing to say with fewer than two people, or after a draw that had no exclusions.
  if (event.participants.length < 2 || (isDrawn && pairs.length === 0)) return null;

  return (
    <Section
      id="keep-apart"
      title={isDrawn ? "Kept apart" : "Keep apart"}
      description={
        isDrawn
          ? "These pairs did not draw each other. Reset the draw to change them."
          : "Partners, housemates, last year's match: pick two people who shouldn't draw each other."
      }
    >
      {isDrawn ? null : <AddPairForm event={event} />}

      {pairs.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {pairs.map((pair) => (
            <li
              key={pair.id}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line-strong bg-surface py-1 pr-1 pl-3.5 text-sm font-medium"
            >
              <span className={isDrawn ? "pr-2.5" : undefined}>{pair.label}</span>
              {isDrawn ? null : (
                <button
                  type="button"
                  aria-label={`Stop keeping ${pair.label} apart`}
                  title="Remove"
                  disabled={removing}
                  onClick={() => {
                    remove(pair.id);
                  }}
                  className="grid size-7 cursor-pointer place-items-center rounded-full text-ink-faint transition-colors hover:bg-sunken hover:text-ink disabled:opacity-50"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function AddPairForm({ event }: { readonly event: OrganizerEvent }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [add, adding] = useAction(addExclusionAction.bind(null, event.adminToken), () => {
    setFirst("");
    setSecond("");
  });

  // People already kept apart from the first choice cannot be picked again as the second.
  const takenWithFirst = new Set(
    event.exclusions.flatMap((exclusion) =>
      exclusion.participantAId === first
        ? [exclusion.participantBId]
        : exclusion.participantBId === first
          ? [exclusion.participantAId]
          : [],
    ),
  );

  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
      onSubmit={(submitEvent) => {
        submitEvent.preventDefault();
        if (first !== "" && second !== "") add(first, second);
      }}
    >
      <SelectField
        label="First person"
        value={first}
        onChange={(changeEvent) => {
          setFirst(changeEvent.target.value);
          setSecond("");
        }}
      >
        <option value="">Choose someone</option>
        {event.participants.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Second person"
        value={second}
        disabled={first === ""}
        onChange={(changeEvent) => {
          setSecond(changeEvent.target.value);
        }}
      >
        <option value="">Choose someone</option>
        {event.participants
          .filter((person) => person.id !== first && !takenWithFirst.has(person.id))
          .map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
      </SelectField>
      <Button
        type="submit"
        variant="secondary"
        className="sm:mt-[1.625rem]"
        disabled={first === "" || second === ""}
        pending={adding}
      >
        Keep apart
      </Button>
    </form>
  );
}
