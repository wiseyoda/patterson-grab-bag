import { GmailFlash } from "@/components/gmail-flash";
import { CreateExchangeForm } from "@/components/landing/create-exchange-form";
import { RecentExchanges } from "@/components/landing/recent-exchanges";
import { SlipScatter } from "@/components/landing/slip-scatter";
import { Wordmark } from "@/components/brand/wordmark";

const STEPS = [
  {
    title: "Add everyone",
    body: "Type names or paste a list. If two people shouldn't draw each other, say so and the draw will keep them apart.",
  },
  {
    title: "Draw names",
    body: "One press. Nobody draws themselves, and every arrangement that fits your rules is equally likely.",
  },
  {
    title: "Send each person their link",
    body: "They unfold their slip in private, see who they drew, and leave gift hints for whoever drew them.",
  },
] as const;

const FACTS = [
  {
    title: "You organize blind",
    body: "The draw happens out of your sight and is never shown to you, so you can take part like everyone else.",
  },
  {
    title: "A link is a key",
    body: "There are no accounts or passwords. Whoever holds a link can use it, so each one goes to its owner and nobody else.",
  },
  {
    title: "Opened slips stay put",
    body: "You can redraw as often as you like. Anyone who has already looked keeps the name they saw.",
  },
  {
    title: "Yours to delete",
    body: "Delete an exchange and its names, contact details and wishlists are gone. There is no ad network or tracker here to have copied them.",
  },
] as const;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  // Set by the Gmail callback when a connection attempt cannot be tied to an exchange.
  const { gmail } = await searchParams;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="py-6">
        <Wordmark />
      </header>

      <main className="flex flex-1 flex-col gap-20 pb-20 sm:gap-28">
        <section className="grid items-center gap-10 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-16 lg:pt-10">
          <div className="flex max-w-xl flex-col gap-8">
            <div className="flex flex-col gap-5">
              <h1 className="text-[clamp(2.5rem,6vw+1rem,4.5rem)] leading-[0.98] font-semibold tracking-[-0.035em]">
                Names in a hat, minus the hat.
              </h1>
              <p className="max-w-[34rem] text-lg text-ink-soft sm:text-xl">
                Add everyone, draw names, and send each person a private link. Nobody sees who drew
                whom, including you.
              </p>
            </div>
            <CreateExchangeForm />
          </div>
          <SlipScatter />
        </section>

        <section aria-labelledby="steps-heading" className="flex flex-col gap-8">
          <h2 id="steps-heading" className="text-3xl">
            How it works
          </h2>
          <ol className="grid gap-x-10 gap-y-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-3 border-t border-line-strong pt-5">
                <span aria-hidden="true" className="text-sm font-medium text-ink-faint tabular">
                  {index + 1}
                </span>
                <h3 className="text-xl">{step.title}</h3>
                <p className="text-ink-soft">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="facts-heading"
          className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <h2 id="facts-heading" className="text-3xl">
            Worth knowing before you start
          </h2>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {FACTS.map((fact) => (
              <div key={fact.title} className="flex flex-col gap-2">
                <dt className="text-lg font-semibold tracking-tight">{fact.title}</dt>
                <dd className="text-ink-soft">{fact.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <RecentExchanges />
      </main>

      <footer className="flex flex-col gap-1 border-t border-line py-8 text-sm text-ink-faint sm:flex-row sm:justify-between">
        <p>Grab Bag draws names for gift exchanges.</p>
        <p>No accounts, no ads, no tracking.</p>
      </footer>

      <GmailFlash outcome={Array.isArray(gmail) ? gmail[0] : gmail} />
    </div>
  );
}
