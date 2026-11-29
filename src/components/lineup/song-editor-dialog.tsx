"use client";

import { Loader2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { renameSongAction } from "@/app/actions/team";
import { useCan } from "@/components/app/session-context";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { songSchema } from "@/lib/validation";
import { savedNote } from "@/lib/offline/sync";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useEvents, useKeyOptions, useQueueChange, useSync, useSyncState } from "@/hooks/queries";
import type { Song } from "@/lib/db/types";

const fieldCls = "mt-1 h-11 rounded-xl text-base";

export function SongEditorDialog({
  open,
  onOpenChange,
  song,
  titleEditable = false,
  renamable = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  song: Song;
  /** New song: the title is typed in. */
  titleEditable?: boolean;
  /** Existing library song: the title can be changed (online only). */
  renamable?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl break-words">{titleEditable ? "New song" : renamable ? "Edit song" : song.title}</DialogTitle>
          <DialogDescription>Saved to the song library (the “Songs” tab in the sheet).</DialogDescription>
        </DialogHeader>
        {/* Mounted fresh on each open, so the form starts from the latest song. */}
        {open && <SongForm song={song} titleEditable={titleEditable} renamable={renamable} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const canon = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");

function SongForm({
  song,
  titleEditable,
  renamable,
  onDone,
}: {
  song: Song;
  titleEditable: boolean;
  renamable: boolean;
  onDone: () => void;
}) {
  const queueChange = useQueueChange();
  const sync = useSync();
  const { outbox } = useSyncState();
  const canEditLineups = useCan("lineup:edit");
  const { data: events } = useEvents();
  const { data: keys = [] } = useKeyOptions();
  const [draft, setDraft] = useState<Song>(song);
  const [error, setError] = useState<string | null>(null);
  const [updateLineups, setUpdateLineups] = useState(true);
  const [renaming, startRename] = useTransition();
  const set = (patch: Partial<Song>) => setDraft((d) => ({ ...d, ...patch }));

  const isRename = renamable && song.title.trim() !== "" && draft.title.trim() !== song.title.trim();
  // How many lineup slots use the current title (all services, past and upcoming).
  const usedIn = useMemo(() => {
    const key = canon(song.title);
    if (!renamable || !key || !events) return 0;
    return events.events.reduce((n, e) => n + e.slots.filter((s) => canon(s.song_title) === key).length, 0);
  }, [events, renamable, song.title]);

  const rename = (parsed: Song) =>
    startRename(async () => {
      if (!navigator.onLine) return void setError("Renaming a song needs internet. Connect and try again.");
      if (outbox.some((i) => i.op.kind === "song" && canon(i.op.song.title) === canon(song.title))) {
        return void setError("This song has unsynced changes. Tap Sync first, then rename it.");
      }
      const res = await renameSongAction({ from: song.title, song: parsed, updateLineups: updateLineups && canEditLineups });
      if (!res.ok) return void setError(res.error);
      const n = res.data.lineups;
      toast.success(
        n ? `Renamed to “${parsed.title}” · ${n} lineup ${n === 1 ? "slot" : "slots"} updated` : `Renamed to “${parsed.title}”`,
      );
      void sync();
      onDone();
    });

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
        if (isRename) return rename(parsed.data);
        queueChange({ kind: "song", song: parsed.data }, `Song · ${parsed.data.title}`);
        toast.success(`Song saved${savedNote()}`);
        onDone();
      }}
    >
      {(titleEditable || renamable) && (
        <div>
          <label className="block text-sm font-medium">
            Title
            <Input required maxLength={200} value={draft.title} onChange={(e) => set({ title: e.target.value })} className={fieldCls} />
          </label>
          {isRename && (
            <div className="mt-2 rounded-2xl bg-cream px-4 py-3 text-sm text-cream-foreground">
              <p>
                Renaming <span className="font-semibold">“{song.title}”</span>. Lyrics, chords and key stay with the song. Needs internet.
              </p>
              {usedIn > 0 && canEditLineups && (
                <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
                  <Checkbox className="size-5" checked={updateLineups} onCheckedChange={(v) => setUpdateLineups(v === true)} />
                  <span>
                    Also rename it in{" "}
                    <span className="font-semibold">
                      {usedIn} lineup {usedIn === 1 ? "slot" : "slots"}
                    </span>{" "}
                    so its history stays together
                  </span>
                </label>
              )}
              {usedIn > 0 && !canEditLineups && (
                <p className="mt-1 text-xs opacity-80">
                  Lineups that use the old title keep it. Ask a worship leader to rename it if you want those updated too.
                </p>
              )}
            </div>
          )}
        </div>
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
          disabled={renaming}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-60"
        >
          {renaming && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isRename ? (renaming ? "Renaming…" : "Rename & save") : "Save song"}
        </button>
      </div>
    </form>
  );
}
