"use client";

import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";

import { forgetExchange, useRecentExchanges } from "@/lib/recent-exchanges";

/** Exchanges organized from this browser, so a lost link is not a lost exchange. */
export function RecentExchanges() {
  const exchanges = useRecentExchanges();
  if (exchanges.length === 0) return null;

  return (
    <section aria-labelledby="recent-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="recent-heading" className="text-2xl">
          Pick up where you left off
        </h2>
        <p className="text-ink-soft">Exchanges you&rsquo;ve organized in this browser.</p>
      </div>
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {exchanges.map((exchange) => (
          <li key={exchange.adminToken} className="flex items-center gap-2">
            <Link
              href={`/admin/${exchange.adminToken}` as Route}
              className="group flex min-h-14 flex-1 items-center justify-between gap-4 py-3 font-medium"
            >
              <span className="underline-offset-4 group-hover:underline">{exchange.name}</span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 text-ink-faint transition-transform group-hover:translate-x-0.5"
              />
            </Link>
            <button
              type="button"
              onClick={() => {
                forgetExchange(exchange.adminToken);
              }}
              aria-label={`Forget ${exchange.name} on this device`}
              title="Forget on this device"
              className="grid size-9 cursor-pointer place-items-center rounded-control text-ink-faint transition-colors hover:bg-sunken hover:text-ink"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
