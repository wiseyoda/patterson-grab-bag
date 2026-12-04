"use client";

import { Copy, KeyRound, Mail } from "lucide-react";
import { useState } from "react";

import { emailOrganizerLinkAction } from "@/app/admin/[adminToken]/actions";
import { Button, ButtonLink, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/clipboard";
import { formFeedback, useFormAction } from "@/lib/use-action";
import type { OrganizerEvent } from "@/server/events";

interface OrganizerLinkSectionProps {
  readonly event: OrganizerEvent;
  readonly origin: string;
  /** True on the first visit after creating the exchange, when saving the link matters most. */
  readonly emphasized: boolean;
}

/**
 * There are no accounts, so this page's address is the organizer's only key. This is where they
 * are told so, and given two ways to keep it.
 */
export function OrganizerLinkSection({ event, origin, emphasized }: OrganizerLinkSectionProps) {
  const toast = useToast();
  const [emailing, setEmailing] = useState(false);
  // Captured once: the emphasis should survive the page refreshing its data.
  const [isEmphasized] = useState(emphasized);
  const link = `${origin}/admin/${event.adminToken}`;
  const gmailAddress = event.gmail.state === "connected" ? event.gmail.address : null;

  const mailto = `mailto:?subject=${encodeURIComponent(`Organizer link for ${event.name}`)}&body=${encodeURIComponent(
    `Keep this link: it is the only way to manage ${event.name}.\n\n${link}`,
  )}`;

  return (
    <section
      id="organizer-link"
      aria-labelledby="organizer-link-heading"
      className={cn(
        "flex flex-col gap-4 rounded-panel border p-5 sm:flex-row sm:items-center sm:justify-between",
        isEmphasized ? "border-accent/30 bg-accent-wash" : "border-line",
      )}
    >
      <div className="flex gap-3.5">
        <KeyRound aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-accent" />
        <div className="flex max-w-prose flex-col gap-1">
          <h2 id="organizer-link-heading" className="text-base font-semibold tracking-normal">
            {isEmphasized ? "First, save this page's link" : "This page's link is your key"}
          </h2>
          <p className="text-[0.9375rem] text-ink-soft">
            There&rsquo;s no account to log into: the address of this page is the only way back to
            your exchange. Keep it somewhere safe, and keep it to yourself.
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col lg:flex-row">
        <Button
          variant={isEmphasized ? "primary" : "secondary"}
          size="sm"
          icon={<Copy aria-hidden="true" className="size-4" />}
          onClick={() => {
            void copyText(link).then((copied) => {
              if (copied) toast.success("Organizer link copied");
              else
                toast.error("Your browser blocked copying. Copy the address from the address bar.");
            });
          }}
        >
          Copy link
        </Button>
        {gmailAddress ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<Mail aria-hidden="true" className="size-4" />}
            onClick={() => {
              setEmailing(true);
            }}
          >
            Email it to me
          </Button>
        ) : (
          <ButtonLink
            external
            href={mailto}
            variant="secondary"
            size="sm"
            icon={<Mail aria-hidden="true" className="size-4" />}
          >
            Email it to me
          </ButtonLink>
        )}
      </div>

      <Dialog
        open={emailing}
        onClose={() => {
          setEmailing(false);
        }}
        title="Email yourself the link"
        description="Sent from your connected Gmail account."
      >
        <EmailLinkForm
          adminToken={event.adminToken}
          defaultEmail={gmailAddress ?? ""}
          onClose={() => {
            setEmailing(false);
          }}
        />
      </Dialog>
    </section>
  );
}

interface EmailLinkFormProps {
  readonly adminToken: string;
  readonly defaultEmail: string;
  readonly onClose: () => void;
}

function EmailLinkForm({ adminToken, defaultEmail, onClose }: EmailLinkFormProps) {
  const toast = useToast();
  const [state, formAction] = useFormAction(
    emailOrganizerLinkAction.bind(null, adminToken),
    (message) => {
      toast.success(message ?? "Sent");
      onClose();
    },
  );
  const { errors, values, message } = formFeedback(state);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Send to"
        name="email"
        type="email"
        inputMode="email"
        defaultValue={values.email ?? defaultEmail}
        error={errors.email}
        autoComplete="email"
        required
      />
      <FormMessage>{message}</FormMessage>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton>Send link</SubmitButton>
      </div>
    </form>
  );
}
