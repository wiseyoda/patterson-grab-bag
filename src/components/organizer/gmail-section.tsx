"use client";

import { connectGmailAction, disconnectGmailAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/lib/use-action";
import type { OrganizerEvent } from "@/server/events";

import { Section } from "./section";

/**
 * Optional: let the app send invitations from the organizer's own Gmail address. Hidden
 * entirely when the site has no Google credentials configured.
 */
export function GmailSection({ event }: { readonly event: OrganizerEvent }) {
  const toast = useToast();
  // Connecting ends in a redirect to Google, so there is no success to handle here.
  const [connect, connecting] = useAction(connectGmailAction.bind(null, event.adminToken));
  const [disconnect, disconnecting] = useAction(
    disconnectGmailAction.bind(null, event.adminToken),
    () => {
      toast.success("Gmail disconnected");
    },
  );

  const { gmail } = event;
  if (gmail.state === "unavailable") return null;

  return (
    <Section
      id="gmail"
      title="Send from your Gmail"
      description={
        gmail.state === "connected" ? (
          <>
            Invitations go out from{" "}
            <strong className="font-medium text-ink">{gmail.address}</strong>. Grab Bag can send on
            your behalf for this exchange and nothing else: it can&rsquo;t read your mail.
          </>
        ) : gmail.state === "revoked" ? (
          <>
            Google stopped accepting the connection to{" "}
            <strong className="font-medium text-ink">{gmail.address}</strong>. Connect again to keep
            emailing invitations.
          </>
        ) : (
          "Optional. Connect your Gmail and invitations arrive from an address your people already know, instead of you copying each link by hand. Grab Bag can only send: it can't read your mail."
        )
      }
    >
      <div className="flex flex-wrap gap-2">
        {gmail.state === "connected" ? (
          <Button
            variant="secondary"
            pending={disconnecting}
            onClick={() => {
              disconnect();
            }}
          >
            Disconnect Gmail
          </Button>
        ) : (
          <Button
            variant={gmail.state === "revoked" ? "primary" : "secondary"}
            pending={connecting}
            onClick={() => {
              connect();
            }}
          >
            {gmail.state === "revoked" ? "Reconnect Gmail" : "Connect Gmail"}
          </Button>
        )}
      </div>
    </Section>
  );
}
