import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Mark } from "@/components/brand/wordmark";
import { RevealExperience } from "@/components/reveal/reveal-experience";
import { firstName } from "@/domain/contact";
import { tokenSchema } from "@/domain/schemas";
import { getParticipantView, type ParticipantView } from "@/server/reveal";

type Props = PageProps<"/reveal/[accessToken]">;

async function loadView(
  params: Props["params"],
): Promise<{ accessToken: string; view: ParticipantView }> {
  const { accessToken } = await params;
  if (!tokenSchema.safeParse(accessToken).success) notFound();
  const view = (await getParticipantView(accessToken)) ?? notFound();
  return { accessToken, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { view } = await loadView(params);
  // This is what a messaging app shows as the link preview. It names the participant and the
  // exchange, which they already know, and nothing about the match, which is not on the page.
  const title = `${firstName(view.name)}'s slip for ${view.event.name}`;
  const description = "Open your private link to see who you drew.";
  return {
    title,
    description,
    openGraph: { title, description },
    robots: { index: false, follow: false },
  };
}

export default async function RevealPage({ params }: Props) {
  const { accessToken, view } = await loadView(params);

  return (
    <div className="on-table flex min-h-dvh flex-col items-center px-5">
      {/* Lamplight on the tablecloth. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_30%,var(--color-table-raised),transparent)]"
      />
      <main className="relative flex w-full max-w-md flex-1 flex-col items-center gap-10 pt-10 pb-16 sm:pt-16">
        <p className="text-center text-sm font-medium text-ink-soft">{view.event.name}</p>
        <RevealExperience accessToken={accessToken} view={view} />
      </main>
      <footer className="relative flex items-center gap-2 pb-8 text-sm text-ink-faint">
        <Mark className="size-5" />
        Grab Bag
      </footer>
    </div>
  );
}
