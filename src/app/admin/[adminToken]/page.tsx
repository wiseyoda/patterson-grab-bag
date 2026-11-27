import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Wordmark } from "@/components/brand/wordmark";
import { GmailFlash } from "@/components/gmail-flash";
import { DeleteSection } from "@/components/organizer/delete-section";
import { DrawSection } from "@/components/organizer/draw-section";
import { GmailSection } from "@/components/organizer/gmail-section";
import { KeepApartSection } from "@/components/organizer/keep-apart-section";
import { OrganizerHeader } from "@/components/organizer/organizer-header";
import { OrganizerLinkSection } from "@/components/organizer/organizer-link-section";
import { OrganizerPageEffects } from "@/components/organizer/page-effects";
import { PeopleSection } from "@/components/organizer/people-section";
import { ProgressTrack } from "@/components/organizer/progress-track";
import { tokenSchema } from "@/domain/schemas";
import { appUrl } from "@/server/app-url";
import { getOrganizerEvent, type OrganizerEvent } from "@/server/events";

type Props = PageProps<"/admin/[adminToken]">;

/**
 * Upper bound, in seconds, for this page's Server Actions. Everything is quick except emailing a
 * large exchange: Gmail is sent to one message at a time, at roughly two a second.
 */
export const maxDuration = 120;

async function loadEvent(params: Props["params"]): Promise<OrganizerEvent> {
  const { adminToken } = await params;
  // Reject anything that is not token-shaped before it reaches the database.
  if (!tokenSchema.safeParse(adminToken).success) notFound();
  return (await getOrganizerEvent(adminToken)) ?? notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await loadEvent(params);
  return {
    title: `${event.name} (organizer)`,
    // The address of this page is a secret; it must never be indexed.
    robots: { index: false, follow: false },
  };
}

const firstValue = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export default async function OrganizerPage({ params, searchParams }: Props) {
  const [event, query] = await Promise.all([loadEvent(params), searchParams]);
  const origin = appUrl();
  const isDrawn = event.drawnAt !== null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 sm:px-8">
      <header className="py-6">
        <Wordmark />
      </header>

      <main className="flex flex-1 flex-col gap-12 pb-24">
        <div className="flex flex-col gap-8 pt-2">
          <OrganizerHeader event={event} />
          <ProgressTrack event={event} />
        </div>

        <OrganizerLinkSection
          event={event}
          origin={origin}
          emphasized={firstValue(query.new) === "1"}
        />

        {/* Before the draw the work is the list, then the draw. After it, the work is the links. */}
        {isDrawn ? (
          <>
            <PeopleSection event={event} origin={origin} />
            <DrawSection event={event} />
            <KeepApartSection event={event} />
          </>
        ) : (
          <>
            <PeopleSection event={event} origin={origin} />
            <KeepApartSection event={event} />
            <DrawSection event={event} />
          </>
        )}

        <GmailSection event={event} />
        <DeleteSection event={event} />
      </main>

      <OrganizerPageEffects adminToken={event.adminToken} name={event.name} live={isDrawn} />
      <GmailFlash outcome={firstValue(query.gmail)} />
    </div>
  );
}
