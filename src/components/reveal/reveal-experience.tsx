"use client";

import { CalendarDays, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { openMatchAction } from "@/app/reveal/[accessToken]/actions";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/ui/local-time";
import { firstName } from "@/domain/contact";
import { formatPlainDate } from "@/domain/plain-date";
import { useAction } from "@/lib/use-action";
import type { Match, ParticipantView } from "@/server/reveal";

import { FOLD_DURATION_MS, FoldingSlip } from "./folding-slip";
import { WishlistEditor } from "./wishlist-editor";

interface RevealExperienceProps {
  readonly accessToken: string;
  readonly view: ParticipantView;
}

/**
 * A participant's private page.
 *
 * The page arrives without the match in it. It is fetched each time the participant unfolds
 * their slip, and dropped again once they fold it back up, so the page can be left open or
 * revisited at the party without giving anything away: a folded slip has no name in it for a
 * screen reader, a search or a copy to find. Asking every time also means a slip left open
 * through a redraw never shows a name that has since changed.
 */
export function RevealExperience({ accessToken, view }: RevealExperienceProps) {
  const [match, setMatch] = useState<Match | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [unfold, unfolding] = useAction(openMatchAction.bind(null, accessToken), (result) => {
    setMatch(result);
    setIsOpen(true);
  });

  // Hold on to the name only until the paper has finished folding over it.
  useEffect(() => {
    if (isOpen || !match) return;
    const timer = setTimeout(() => {
      setMatch(null);
    }, FOLD_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isOpen, match]);

  const name = firstName(view.name);
  const { event } = view;

  if (!event.isDrawn) {
    return (
      <div className="flex w-full flex-col gap-10">
        <header className="flex flex-col gap-3 text-center">
          <h1 className="text-[clamp(2rem,6vw+0.75rem,3rem)] leading-[1.02] tracking-[-0.03em]">
            Nothing to unfold yet, {name}.
          </h1>
          <p className="text-lg text-ink-soft">
            Names haven&rsquo;t been drawn for {event.name}. You&rsquo;ll hear when they have, and
            this same link will show you who you drew.
          </p>
        </header>
        <EventDetails event={event} />
        <div className="flex flex-col gap-3">
          <p className="text-ink-soft">
            While you wait, leave a few hints for whoever ends up drawing you.
          </p>
          <WishlistEditor accessToken={accessToken} wishlist={view.wishlist} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-10">
      <header className="flex flex-col gap-3 text-center">
        <h1 className="text-[clamp(2rem,6vw+0.75rem,3rem)] leading-[1.02] tracking-[-0.03em]">
          {isOpen
            ? `Shh, ${name}.`
            : view.revealedAt
              ? `Welcome back, ${name}.`
              : `${name}, you've drawn a name.`}
        </h1>
        <p className="text-lg text-ink-soft">
          {isOpen ? (
            "This one's yours to keep quiet."
          ) : view.revealedAt ? (
            <>
              You first opened your slip on <LocalTime date={view.revealedAt} />. It&rsquo;s folded
              again in case anyone&rsquo;s nearby.
            </>
          ) : (
            "Check nobody's reading over your shoulder, then unfold your slip."
          )}
        </p>
      </header>

      <div className="flex w-full flex-col items-center gap-7">
        <FoldingSlip name={match?.recipientName ?? null} open={isOpen} />
        {/* Announce the result to screen readers, who get nothing from the animation. */}
        <p className="sr-only" role="status">
          {isOpen && match ? `You drew ${match.recipientName}.` : ""}
        </p>

        {isOpen ? (
          <Button
            variant="quiet"
            onClick={() => {
              setIsOpen(false);
            }}
          >
            Fold it back up
          </Button>
        ) : (
          <Button
            className="px-7"
            pending={unfolding}
            onClick={() => {
              unfold();
            }}
          >
            Unfold your slip
          </Button>
        )}
      </div>

      {isOpen && match ? (
        <section
          aria-labelledby="hints-heading"
          className="flex w-full flex-col gap-2 border-t border-line pt-6"
        >
          <h2 id="hints-heading" className="text-lg font-semibold tracking-tight">
            {firstName(match.recipientName)}&rsquo;s wishlist
          </h2>
          {match.recipientWishlist ? (
            <p className="whitespace-pre-line text-ink-soft">{match.recipientWishlist}</p>
          ) : (
            <p className="text-ink-soft">
              Nothing yet. Check back before you shop: this page always shows their latest hints.
            </p>
          )}
        </section>
      ) : null}

      <EventDetails event={event} />

      <div className="w-full border-t border-line pt-6">
        <WishlistEditor accessToken={accessToken} wishlist={view.wishlist} />
      </div>
    </div>
  );
}

function EventDetails({ event }: { readonly event: ParticipantView["event"] }) {
  if (!event.eventDate && !event.budget && !event.rules) return null;

  return (
    <section
      aria-label="About this exchange"
      className="flex w-full flex-col gap-3 border-t border-line pt-6"
    >
      <dl className="flex flex-col gap-2">
        {event.eventDate ? (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">Date</dt>
            <CalendarDays aria-hidden="true" className="size-4 text-ink-faint" />
            <dd>{formatPlainDate(event.eventDate, "long")}</dd>
          </div>
        ) : null}
        {event.budget ? (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">Budget</dt>
            <Wallet aria-hidden="true" className="size-4 text-ink-faint" />
            <dd>Budget {event.budget}</dd>
          </div>
        ) : null}
      </dl>
      {event.rules ? <p className="whitespace-pre-line text-ink-soft">{event.rules}</p> : null}
    </section>
  );
}
