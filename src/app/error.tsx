"use client";

import { Wordmark } from "@/components/brand/wordmark";
import { Button } from "@/components/ui/button";

interface ErrorPageProps {
  /** Next.js attaches a `digest` that matches the server log entry for this failure. */
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

/** Shown when a page fails to render. The details are in the server log, not on screen. */
export default function ErrorPage({ error, reset }: ErrorPageProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 sm:px-8">
      <header className="py-6">
        <Wordmark />
      </header>
      <main className="flex flex-1 flex-col items-start justify-center gap-6 pb-32">
        <div className="flex max-w-prose flex-col gap-3">
          <h1 className="text-4xl tracking-[-0.03em] sm:text-5xl">That didn&rsquo;t load</h1>
          <p className="text-lg text-ink-soft">
            The problem is on our side, and nothing you&rsquo;ve entered has been lost. Trying again
            usually does it.
          </p>
          {error.digest ? (
            <p className="text-sm text-ink-faint">Reference: {error.digest}</p>
          ) : null}
        </div>
        <Button onClick={reset}>Try again</Button>
      </main>
    </div>
  );
}
