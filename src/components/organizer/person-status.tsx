import { Check, Circle, Send } from "lucide-react";

import { LocalTime } from "@/components/ui/local-time";
import type { ParticipantStatus } from "@/domain/participant-status";

/** Where a participant has got to, as quiet text: the list is scanned far more than it is read. */
export function PersonStatus({ status }: { readonly status: ParticipantStatus }) {
  switch (status.kind) {
    case "waiting":
      return null;
    case "ready":
      return (
        <span className="inline-flex items-center gap-1.5 text-ink-faint">
          <Circle aria-hidden="true" className="size-3.5" />
          Not sent yet
        </span>
      );
    case "invited":
      return (
        <span className="inline-flex items-center gap-1.5 text-ink-soft">
          <Send aria-hidden="true" className="size-3.5" />
          <span>
            {status.via === "EMAIL" ? "Emailed" : "Sent"} <LocalTime date={status.at} />
          </span>
        </span>
      );
    case "opened":
      return (
        <span className="inline-flex items-center gap-1.5 font-medium text-accent">
          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
          <span>
            Opened <LocalTime date={status.at} />
          </span>
        </span>
      );
  }
}
