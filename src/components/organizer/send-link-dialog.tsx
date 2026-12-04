"use client";

import { Copy, Link2, Mail, MessageSquare, Share2 } from "lucide-react";
import type { ReactNode } from "react";

import {
  clearInvitationAction,
  markInvitedAction,
  sendInvitesAction,
} from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LocalTime } from "@/components/ui/local-time";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { firstName } from "@/domain/contact";
import { inviteMessage, mailtoHref, smsHref, type InviteContext } from "@/domain/invite-message";
import { copyText } from "@/lib/clipboard";
import { useAction } from "@/lib/use-action";
import { useHydrated } from "@/lib/use-hydrated";
import type { OrganizerEvent, OrganizerParticipant } from "@/server/events";

interface SendLinkDialogProps {
  readonly event: OrganizerEvent;
  readonly origin: string;
  readonly person: OrganizerParticipant | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

/**
 * Every way to get one person their private link: text, email, the phone's share sheet, or a
 * plain copy. Whichever is used, the person is marked as sent.
 *
 * For everything but Gmail, the app only knows the organizer reached for a way of sending: a
 * text can be abandoned in the composer. So the dialog says what it recorded and offers to take
 * it back.
 */
export function SendLinkDialog({ event, origin, person, open, onClose }: SendLinkDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={person ? `Send ${firstName(person.name)} their link` : "Send link"}
      description="It opens their slip, so it should reach them and nobody else."
    >
      {person ? (
        <SendOptions event={event} origin={origin} person={person} onClose={onClose} />
      ) : null}
    </Dialog>
  );
}

interface SendOptionsProps {
  readonly event: OrganizerEvent;
  readonly origin: string;
  readonly person: OrganizerParticipant;
  readonly onClose: () => void;
}

function SendOptions({ event, origin, person, onClose }: SendOptionsProps) {
  const toast = useToast();
  const hydrated = useHydrated();
  const canShare = hydrated && typeof navigator.share === "function";

  const link = `${origin}/reveal/${person.accessToken}`;
  const context: InviteContext = {
    participantName: person.name,
    eventName: event.name,
    eventDate: event.eventDate,
    budget: event.budget,
    link,
  };
  const message = inviteMessage(context);
  const name = firstName(person.name);

  const [markSent] = useAction(markInvitedAction.bind(null, event.adminToken));
  const [markNotSent, clearing] = useAction(clearInvitationAction.bind(null, event.adminToken));
  const [emailViaGmail, emailing] = useAction(
    sendInvitesAction.bind(null, event.adminToken),
    (summary) => {
      const failure = summary.failed[0];
      if (failure) {
        toast.error(`Couldn't email ${name}. ${failure.reason}`);
        return;
      }
      toast.success(`Emailed ${name}`);
      onClose();
    },
  );

  const copy = async (text: string, confirmation: string): Promise<void> => {
    if (await copyText(text)) {
      toast.success(confirmation);
      markSent(person.id);
      onClose();
    } else {
      toast.error("Your browser blocked copying. Select the link below and copy it by hand.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-control border border-line">
        {person.phone ? (
          <Option
            icon={<MessageSquare aria-hidden="true" className="size-5" />}
            label="Text it"
            detail={person.phone}
            href={smsHref(person.phone, context)}
            onUse={() => {
              markSent(person.id);
            }}
          />
        ) : null}

        {person.email && event.gmail.state === "connected" ? (
          <Option
            icon={
              emailing ? (
                <Spinner className="size-5" />
              ) : (
                <Mail aria-hidden="true" className="size-5" />
              )
            }
            label="Email it from your Gmail"
            detail={person.email}
            disabled={emailing}
            onUse={() => {
              emailViaGmail(person.id);
            }}
          />
        ) : null}
        {person.email && event.gmail.state !== "connected" ? (
          <Option
            icon={<Mail aria-hidden="true" className="size-5" />}
            label="Email it from your mail app"
            detail={person.email}
            href={mailtoHref(person.email, context)}
            onUse={() => {
              markSent(person.id);
            }}
          />
        ) : null}

        {canShare ? (
          <Option
            icon={<Share2 aria-hidden="true" className="size-5" />}
            label="Share"
            detail="WhatsApp, Messenger and other apps"
            onUse={() => {
              navigator
                .share({ text: message })
                .then(() => {
                  markSent(person.id);
                })
                // Closing the share sheet rejects the promise; that is not an error.
                .catch(() => undefined);
            }}
          />
        ) : null}

        <Option
          icon={<Copy aria-hidden="true" className="size-5" />}
          label="Copy a message with the link"
          detail="Ready to paste anywhere"
          onUse={() => void copy(message, "Message copied")}
        />
        <Option
          icon={<Link2 aria-hidden="true" className="size-5" />}
          label="Copy the link on its own"
          detail={link.replace(/^https?:\/\//, "")}
          onUse={() => void copy(link, "Link copied")}
        />
      </ul>

      {person.invitedAt && !person.revealedAt ? (
        <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-ink-soft">
          <span>
            Marked as sent <LocalTime date={person.invitedAt} />.
          </span>
          <Button
            variant="quiet"
            size="sm"
            pending={clearing}
            onClick={() => {
              markNotSent(person.id);
            }}
          >
            It didn&rsquo;t go: mark as not sent
          </Button>
        </p>
      ) : null}
    </div>
  );
}

interface OptionProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly detail: string;
  /** When set, the option is a link (it hands off to another app) instead of a button. */
  readonly href?: string;
  readonly disabled?: boolean;
  readonly onUse: () => void;
}

function Option({ icon, label, detail, href, disabled, onUse }: OptionProps) {
  const className =
    "flex min-h-14 w-full cursor-pointer items-center gap-3.5 px-3.5 py-2.5 text-left transition-colors hover:bg-sunken disabled:cursor-wait disabled:opacity-60";
  const content = (
    <>
      <span className="text-accent">{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{label}</span>
        <span className="truncate text-sm text-ink-faint">{detail}</span>
      </span>
    </>
  );

  return (
    <li>
      {href ? (
        <a href={href} onClick={onUse} className={className}>
          {content}
        </a>
      ) : (
        <button type="button" onClick={onUse} disabled={disabled} className={className}>
          {content}
        </button>
      )}
    </li>
  );
}
