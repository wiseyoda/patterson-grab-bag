import type { Metadata } from "next";

import { Slip } from "@/components/brand/slip";
import { Wordmark } from "@/components/brand/wordmark";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Link not found",
  robots: { index: false },
};

/**
 * Shown for unknown pages and for organizer or participant links that match nothing. It never
 * says which: a wrong token and a deleted exchange look the same from outside.
 */
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 sm:px-8">
      <header className="py-6">
        <Wordmark />
      </header>
      <main className="flex flex-1 flex-col items-start justify-center gap-6 pb-32">
        <span aria-hidden="true">
          <Slip name="?" tilt={-6} className="px-[1.4em] text-4xl" />
        </span>
        <div className="flex max-w-prose flex-col gap-3">
          <h1 className="text-4xl tracking-[-0.03em] sm:text-5xl">
            This link doesn&rsquo;t lead anywhere
          </h1>
          <p className="text-lg text-ink-soft">
            It may have lost a few characters on the way, or the exchange it belonged to has been
            deleted. If someone sent it to you, ask them to send it again.
          </p>
        </div>
        <ButtonLink href="/" variant="secondary">
          Go to the home page
        </ButtonLink>
      </main>
    </div>
  );
}
