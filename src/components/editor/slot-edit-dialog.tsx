"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSessionUser } from "@/components/app/session-context";
import { SongCombobox } from "@/components/editor/song-combobox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useKeyOptions, useQueueChange, useSongs } from "@/hooks/queries";
import type { LineupSlot } from "@/lib/db/types";
import type { EditableSlot } from "@/lib/offline/ops";
import { savedNote } from "@/lib/offline/sync";

const inputCls = "mt-1 h-11 rounded-xl text-base";

/** Edit one slot's song right from the service's Lineup tab. Saved like the full editor (on the phone, then synced). */
export function SlotEditDialog({
  slot,
  eventId,
  eventTitle,
  onClose,
}: {
  slot: LineupSlot;
  eventId: string;
  eventTitle: string;
  onClose: () => void;
}) {
  const user = useSessionUser();
  const queueChange = useQueueChange();
  const { data: songs = [] } = useSongs();
  const { data: keys = [] } = useKeyOptions();
  const [v, setV] = useState<EditableSlot>({
    song_title: slot.song_title,
    artist_version: slot.artist_version,
    key: slot.key,
    song_leader: slot.song_leader,
    link: slot.link,
    notes: slot.notes,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<EditableSlot>) => setV((x) => ({ ...x, ...patch }));

  const save = () => {
    if (v.link.trim() && !/^https?:\/\//i.test(v.link.trim())) return setError("Links must start with http:// or https://");
    const changed = (Object.keys(v) as (keyof EditableSlot)[]).some((k) => v[k].trim() !== slot[k].trim());
    if (!changed) return onClose();
    queueChange(
      {
        kind: "lineup",
        eventId,
        submittedBy: user.name,
        slots: [
          {
            slotOrder: slot.slotOrder,
            values: { ...v, song_title: v.song_title.trim(), link: v.link.trim() },
            expected: {
              song_title: slot.song_title,
              artist_version: slot.artist_version,
              key: slot.key,
              song_leader: slot.song_leader,
              link: slot.link,
              notes: slot.notes,
              submitted_by: slot.submitted_by,
            },
          },
        ],
      },
      `${slot.slot} · ${eventTitle}`,
    );
    toast.success(`${slot.slot} saved${savedNote()}`);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{slot.slot}</DialogTitle>
          <DialogDescription>{eventTitle}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="text-sm font-medium">
            Song
            <div className="mt-1">
              <SongCombobox
                label={`${slot.slot} song title`}
                value={v.song_title}
                songs={songs}
                onChange={(t) => set({ song_title: t })}
                onPick={(song) =>
                  set({ song_title: song.title, artist_version: v.artist_version || song.artist, key: v.key || song.defaultKey })
                }
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <label className="block text-sm font-medium">
              Artist / Version
              <Input value={v.artist_version} onChange={(e) => set({ artist_version: e.target.value })} className={inputCls} />
            </label>
            <label className="block text-sm font-medium">
              Key
              <select
                value={v.key}
                onChange={(e) => set({ key: e.target.value })}
                className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 font-mono text-base"
              >
                <option value="">—</option>
                {v.key && !keys.includes(v.key) && <option value={v.key}>{v.key}</option>}
                {keys.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">
            Song Leader
            <Input value={v.song_leader} onChange={(e) => set({ song_leader: e.target.value })} className={inputCls} />
          </label>
          <label className="block text-sm font-medium">
            YouTube / Lyrics link
            <Input
              type="url"
              inputMode="url"
              placeholder="https://"
              value={v.link}
              onChange={(e) => (set({ link: e.target.value }), setError(null))}
              className={inputCls}
            />
          </label>
          <label className="block text-sm font-medium">
            Notes
            <Textarea rows={2} value={v.notes} onChange={(e) => set({ notes: e.target.value })} className="mt-1 rounded-xl text-base" />
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1 max-sm:[&>button]:flex-1">
            <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-4 font-semibold hover:bg-muted">
              Cancel
            </button>
            <button type="submit" className="min-h-11 rounded-xl bg-primary px-5 font-semibold text-primary-foreground">
              Save
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
