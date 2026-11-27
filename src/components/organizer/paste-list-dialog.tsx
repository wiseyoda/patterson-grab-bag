"use client";

import { useState } from "react";

import { importParticipantsAction } from "@/app/admin/[adminToken]/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextAreaField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/limits";
import { parseRoster } from "@/domain/roster-import";
import { useAction } from "@/lib/use-action";

interface PasteListDialogProps {
  readonly adminToken: string;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function PasteListDialog({ adminToken, open, onClose }: PasteListDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Paste a list"
      description="One person per line. Paste from a spreadsheet, a group email or your notes: emails and phone numbers are picked out wherever they sit."
    >
      <PasteListForm adminToken={adminToken} onClose={onClose} />
    </Dialog>
  );
}

const EXAMPLE = `Katie Patterson, katie@example.com, 412-555-0139
Bill Wolfe
Sam Rivera <sam@example.com>`;

function PasteListForm({ adminToken, onClose }: Omit<PasteListDialogProps, "open">) {
  const [text, setText] = useState("");
  const toast = useToast();
  // The same parser runs on the server when the list is submitted; this is only a preview.
  const preview = parseRoster(text);
  const count = preview.entries.length;

  const [importList, importing] = useAction(
    importParticipantsAction.bind(null, adminToken),
    (result) => {
      const added = result.added === 1 ? "1 person added" : `${result.added} people added`;
      const skipped =
        result.alreadyListed.length > 0
          ? ` ${result.alreadyListed.join(", ")} ${result.alreadyListed.length === 1 ? "was" : "were"} already on the list.`
          : "";
      toast.success(`${added}.${skipped}`);
      if (result.notAdded.length > 0) {
        // Stay open: the message appears here, beside the list it is about.
        toast.error(`Couldn't add ${result.notAdded.join(", ")}. Add them one at a time instead.`);
        return;
      }
      onClose();
    },
  );

  return (
    <div className="flex flex-col gap-4">
      <TextAreaField
        label="List of people"
        hideLabel
        rows={7}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        placeholder={EXAMPLE}
        maxLength={LIMITS.rosterPaste}
        spellCheck={false}
        autoFocus
        controlClassName="text-[0.9375rem]"
      />

      {count > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium" aria-live="polite">
            {count === 1 ? "1 person found" : `${count} people found`}
          </p>
          <ul className="flex max-h-44 flex-col divide-y divide-line overflow-y-auto rounded-control border border-line text-sm">
            {preview.entries.map((entry) => (
              <li key={entry.name} className="flex flex-wrap gap-x-3 px-3 py-2">
                <span className="font-medium">{entry.name}</span>
                <span className="text-ink-faint">
                  {[entry.email, entry.phone].filter(Boolean).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {preview.notices.length > 0 ? (
        <ul className="flex flex-col gap-1 rounded-control bg-sunken px-3 py-2.5 text-sm text-ink-soft">
          {preview.notices.map((notice) => (
            <li key={`${notice.line}-${notice.message}`}>
              Line {notice.line}: {notice.message}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={count === 0}
          pending={importing}
          onClick={() => {
            importList(text);
          }}
        >
          {count === 0 ? "Add people" : count === 1 ? "Add 1 person" : `Add ${count} people`}
        </Button>
      </div>
    </div>
  );
}
