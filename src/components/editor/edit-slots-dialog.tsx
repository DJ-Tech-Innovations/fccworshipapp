"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateEventSlotsAction } from "@/app/actions/lineup";
import { useOnline } from "@/components/app/offline-banner";
import { newSlot, type SlotDraft, SlotsEditor, slotsProblem } from "@/components/editor/slots-editor";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSync, useSyncState } from "@/hooks/queries";
import type { EventWithSlots } from "@/lib/db/types";

/** Add, remove, rename and reorder this service's slots (changes the sheet right away). */
export function EditSlotsDialog({
  event,
  dirty,
  onClose,
  onSaved,
}: {
  event: EventWithSlots;
  /** True when the caller has unsaved song edits for this service. */
  dirty?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const online = useOnline();
  const sync = useSync();
  const { outbox } = useSyncState();
  const [slots, setSlots] = useState<SlotDraft[]>(() => event.slots.map((x) => newSlot(x.slot, x.id)));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = outbox.some((i) => "eventId" in i.op && i.op.eventId === event.id);
  const removedWithSongs = event.slots.filter((x) => x.song_title && !slots.some((d) => d.id === x.id));

  const save = () => {
    const problem =
      slotsProblem(slots) ??
      (!online
        ? "Changing slots needs internet."
        : dirty
          ? "Save or discard your song changes first, then edit the slots."
          : waiting
            ? "This service has changes that haven't synced yet. Tap Sync first."
            : null);
    if (problem) return setError(problem);
    setError(null);
    start(async () => {
      const res = await updateEventSlotsAction({ eventId: event.id, slots: slots.map((x) => ({ id: x.id, name: x.name.trim() })) });
      if (!res.ok) return setError(res.error);
      toast.success(`Slots updated — ${res.data.slots} slot${res.data.slots === 1 ? "" : "s"}`);
      onSaved();
      await sync();
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Song slots · {event.title}</DialogTitle>
          <DialogDescription>
            Rename, reorder, add or remove slots. Songs move with their slot. This updates the Google Sheet right away.
          </DialogDescription>
        </DialogHeader>
        <SlotsEditor value={slots} onChange={setSlots} label="Slots for this service" />
        {removedWithSongs.length > 0 && (
          <p className="rounded-xl bg-cream px-3 py-2 text-sm text-cream-foreground">
            Removing {removedWithSongs.map((x) => `“${x.slot}” (${x.song_title})`).join(", ")} also removes{" "}
            {removedWithSongs.length === 1 ? "its song" : "their songs"} from this lineup.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 max-sm:[&>button]:flex-1">
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-4 font-semibold hover:bg-muted">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-60"
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save slots
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
