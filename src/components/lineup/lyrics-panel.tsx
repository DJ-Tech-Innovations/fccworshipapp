"use client";

import { Check, Copy, MonitorPlay, PencilLine } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/bits";
import { useCan } from "@/components/app/session-context";
import { Switch } from "@/components/ui/switch";
import { useQueueChange } from "@/hooks/queries";
import { savedNote } from "@/lib/offline/sync";
import type { LineupSlot, Song } from "@/lib/db/types";
import { lyricsFromChordPro, splitSlides } from "@/lib/lyrics";
import { findSong } from "@/lib/queries";
import { SongEditorDialog } from "./song-editor-dialog";

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Couldn't copy — long-press the text to copy it instead.");
  }
}

function SlidesReadyToggle({ slot, eventId, locked }: { slot: LineupSlot; eventId: string; locked: boolean }) {
  const canToggle = useCan("slides:toggle");
  const queueChange = useQueueChange();
  const toggle = (ready: boolean) => {
    queueChange({ kind: "slides", eventId, slotId: slot.id, ready }, `Slides ${ready ? "ready" : "not ready"} · ${slot.song_title}`);
    toast.success(`${ready ? "Marked slides ready" : "Marked slides not ready"}${savedNote()}`);
  };

  return (
    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
      <Switch
        checked={slot.slidesReady}
        disabled={!canToggle || locked}
        onCheckedChange={toggle}
        aria-label={`Slides ready for ${slot.song_title}`}
      />
      {slot.slidesReady ? <span className="text-success">Slides ready</span> : "Slides not ready"}
    </label>
  );
}

function SlotLyrics({ slot, song, eventId, locked }: { slot: LineupSlot; song?: Song; eventId: string; locked: boolean }) {
  const canEdit = useCan("songs:edit");
  const [editing, setEditing] = useState(false);
  const source = song?.lyrics || (song?.chordpro ? lyricsFromChordPro(song.chordpro) : "");
  const slides = splitSlides(source);

  return (
    <article className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-gold-text uppercase">
            {slot.slotOrder}. {slot.slot}
          </p>
          <h3 className="text-xl font-semibold">{slot.song_title}</h3>
          {slot.artist_version && <p className="text-sm text-muted-foreground">{slot.artist_version}</p>}
        </div>
        <SlidesReadyToggle slot={slot} eventId={eventId} locked={locked} />
      </div>

      {slides.length > 0 ? (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copy(slides.join("\n\n"), "All lyrics")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              <Copy className="size-4" aria-hidden /> Copy all
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-muted"
              >
                <PencilLine className="size-4" aria-hidden /> Edit lyrics
              </button>
            )}
          </div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {slides.map((text, i) => (
              <li key={i} className="group relative rounded-2xl bg-navy p-5 pr-14 text-white dark:bg-secondary">
                <span className="absolute top-3 left-4 text-[11px] font-semibold text-gold">Slide {i + 1}</span>
                <p className="mt-4 text-lg leading-relaxed font-medium break-words whitespace-pre-line sm:text-xl">{text}</p>
                <button
                  type="button"
                  onClick={() => copy(text, `Slide ${i + 1}`)}
                  className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white"
                  aria-label={`Copy slide ${i + 1}`}
                >
                  <Copy className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-muted p-4 text-sm">
          <p>No lyrics in the song library yet.</p>
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground"
            >
              <PencilLine className="size-4" aria-hidden /> Add lyrics
            </button>
          )}
        </div>
      )}

      <SongEditorDialog
        open={editing}
        onOpenChange={setEditing}
        song={
          song ?? { title: slot.song_title, artist: slot.artist_version, defaultKey: slot.key, chordsUrl: "", lyrics: "", chordpro: "" }
        }
      />
    </article>
  );
}

export function LyricsPanel({
  slots,
  songs,
  eventId,
  locked = false,
}: {
  slots: LineupSlot[];
  songs: Song[];
  eventId: string;
  locked?: boolean;
}) {
  const withSongs = slots.filter((s) => s.song_title);
  if (withSongs.length === 0) {
    return (
      <EmptyState icon={MonitorPlay} title="No songs yet">
        Lyrics slides show up here once the lineup is filled in.
      </EmptyState>
    );
  }
  const ready = withSongs.filter((s) => s.slidesReady).length;
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Check className="size-4 text-success" aria-hidden /> {ready} of {withSongs.length} songs have slides ready
      </p>
      {withSongs.map((s) => (
        <SlotLyrics key={s.id} slot={s} song={findSong(songs, s.song_title)} eventId={eventId} locked={locked} />
      ))}
    </div>
  );
}
