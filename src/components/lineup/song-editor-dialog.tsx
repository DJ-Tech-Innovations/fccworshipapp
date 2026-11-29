"use client";

import { useState } from "react";
import { toast } from "sonner";
import { songSchema } from "@/lib/validation";
import { savedNote } from "@/lib/offline/sync";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useKeyOptions, useQueueChange } from "@/hooks/queries";
import type { Song } from "@/lib/db/types";

const fieldCls = "mt-1 h-11 rounded-xl text-base";

export function SongEditorDialog({
  open,
  onOpenChange,
  song,
  titleEditable = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  song: Song;
  titleEditable?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl">{titleEditable ? "Song" : song.title}</DialogTitle>
          <DialogDescription>Saved to the song library (the hidden “Songs” tab).</DialogDescription>
        </DialogHeader>
        {/* Mounted fresh on each open, so the form starts from the latest song. */}
        {open && <SongForm song={song} titleEditable={titleEditable} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SongForm({ song, titleEditable, onDone }: { song: Song; titleEditable: boolean; onDone: () => void }) {
  const queueChange = useQueueChange();
  const { data: keys = [] } = useKeyOptions();
  const [draft, setDraft] = useState<Song>(song);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Song>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        // Same checks the server runs, so problems show now rather than at Sync.
        const parsed = songSchema.safeParse(draft);
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Please check the song details.");
          return;
        }
        queueChange({ kind: "song", song: parsed.data }, `Song · ${parsed.data.title}`);
        toast.success(`Song saved${savedNote()}`);
        onDone();
      }}
    >
      {titleEditable && (
        <label className="block text-sm font-medium">
          Title
          <Input required value={draft.title} onChange={(e) => set({ title: e.target.value })} className={fieldCls} />
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium sm:col-span-2">
          Artist
          <Input value={draft.artist} onChange={(e) => set({ artist: e.target.value })} className={fieldCls} />
        </label>
        <label className="block text-sm font-medium">
          Default key
          <select
            value={draft.defaultKey}
            onChange={(e) => set({ defaultKey: e.target.value })}
            className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base"
          >
            <option value="">—</option>
            {keys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Chord chart link
        <Input
          type="url"
          inputMode="url"
          value={draft.chordsUrl}
          onChange={(e) => set({ chordsUrl: e.target.value })}
          placeholder="https://"
          className={fieldCls}
        />
      </label>
      <label className="block text-sm font-medium">
        Lyrics <span className="font-normal text-muted-foreground">(leave a blank line between slides)</span>
        <Textarea value={draft.lyrics} onChange={(e) => set({ lyrics: e.target.value })} rows={10} className="mt-1 rounded-xl text-base" />
      </label>
      <label className="block text-sm font-medium">
        ChordPro chart <span className="font-normal text-muted-foreground">(optional — e.g. “[G]Amazing [C]grace”)</span>
        <Textarea
          value={draft.chordpro}
          onChange={(e) => set({ chordpro: e.target.value })}
          rows={8}
          className="mt-1 rounded-xl font-mono text-sm"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 max-sm:[&>button]:flex-1">
        <button type="button" onClick={onDone} className="min-h-11 rounded-xl px-4 font-semibold hover:bg-muted">
          Cancel
        </button>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-60"
        >
          Save song
        </button>
      </div>
    </form>
  );
}
