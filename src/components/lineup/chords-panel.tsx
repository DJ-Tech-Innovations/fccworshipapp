"use client";

import { Guitar, Minus, PencilLine, Plus, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { useCan, useSessionUser } from "@/components/app/session-context";
import { useQueueChange } from "@/hooks/queries";
import { savedNote } from "@/lib/offline/sync";
import { SongEditorDialog } from "./song-editor-dialog";
import { useState } from "react";
import { EmptyState, KeyBadge } from "@/components/app/bits";
import { parseChordPro, transposeSheet } from "@/lib/chordpro";
import type { LineupSlot, Song } from "@/lib/db/types";
import { capoHints, formatSemitones, parseKey, prefersFlats, semitonesBetween, transposeKey } from "@/lib/music";
import { findSong } from "@/lib/queries";
import { ChordSheetView } from "./chord-sheet";
import { SlotLinks } from "./slot-list";

function readStored(key: string, fallback: number): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** Per-song transpose, remembered on this device. Only rendered client-side (after data loads). */
function useStoredNumber(key: string, initial = 0): [number, (n: number) => void] {
  const [value, setValue] = useState(() => readStored(key, initial));
  return [
    value,
    (n: number) => {
      setValue(n);
      try {
        localStorage.setItem(key, String(n));
      } catch {
        // ignore
      }
    },
  ];
}

interface SlotChordsProps {
  slot: LineupSlot;
  song?: Song;
  eventId: string;
  eventTitle: string;
  locked: boolean;
}

function SlotChords({ slot, song, eventId, eventTitle, locked }: SlotChordsProps) {
  const user = useSessionUser();
  const canEditLineup = useCan("lineup:edit") && !locked;
  const canEditSong = useCan("songs:edit");
  const queueChange = useQueueChange();
  const [editingSong, setEditingSong] = useState(false);
  const [shift, setShift] = useStoredNumber(`pw:transpose:${slot.id}`);
  const baseKey = slot.key || song?.defaultKey || "";
  const shownKey = baseKey ? transposeKey(baseKey, shift) : "";
  const parsedShown = parseKey(shownKey);
  const hints = shownKey ? capoHints(shownKey) : [];

  let sheet = null;
  if (song?.chordpro) {
    const parsed = parseChordPro(song.chordpro);
    // The chart may be written in a different key than the lineup asks for.
    const chartKey = parsed.key || song.defaultKey;
    const toLineup = chartKey && baseKey ? semitonesBetween(chartKey, baseKey) : 0;
    sheet = transposeSheet(parsed, toLineup + shift, parsedShown ? prefersFlats(parsedShown) : false);
  }

  if (!slot.song_title) return null;

  return (
    <article className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5 md:p-5">
      <p className="text-xs font-semibold tracking-wide text-gold-text uppercase">
        {slot.slotOrder}. {slot.slot}
      </p>
      <h3 className="text-xl font-semibold">{slot.song_title}</h3>
      {slot.artist_version && <p className="text-sm text-muted-foreground">{slot.artist_version}</p>}

      {baseKey ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Transpose">
            <button
              type="button"
              onClick={() => setShift(Math.max(-11, shift - 1))}
              className="flex size-11 items-center justify-center rounded-xl hover:bg-card"
              aria-label="Down a semitone"
            >
              <Minus className="size-5" aria-hidden />
            </button>
            <div className="min-w-24 px-2 text-center">
              <KeyBadge value={shownKey} className="text-lg" />
              <p className="mt-0.5 text-[11px] text-muted-foreground" aria-live="polite">
                {formatSemitones(shift)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShift(Math.min(11, shift + 1))}
              className="flex size-11 items-center justify-center rounded-xl hover:bg-card"
              aria-label="Up a semitone"
            >
              <Plus className="size-5" aria-hidden />
            </button>
          </div>
          {shift !== 0 && (
            <button
              type="button"
              onClick={() => setShift(0)}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-medium hover:bg-muted"
            >
              <RotateCcw className="size-4" aria-hidden /> Back to {baseKey}
            </button>
          )}
          {hints.length > 0 && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Guitar className="size-4" aria-hidden />
              {hints.map((h) => (h.capo === 0 ? `No capo (${h.shapes} shapes)` : `Capo ${h.capo} → ${h.shapes} shapes`)).join(" · ")}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No key set yet.</p>
      )}

      <div className="mt-4">
        <SlotLinks slot={slot} song={song} size="lg" />
      </div>

      {(canEditLineup && shift !== 0 && shownKey) || canEditSong ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {canEditLineup && shift !== 0 && shownKey && (
            <button
              type="button"
              onClick={() => {
                const expected = {
                  song_title: slot.song_title,
                  artist_version: slot.artist_version,
                  key: slot.key,
                  song_leader: slot.song_leader,
                  link: slot.link,
                  notes: slot.notes,
                  submitted_by: slot.submitted_by,
                };
                const values = {
                  song_title: slot.song_title,
                  artist_version: slot.artist_version,
                  key: shownKey,
                  song_leader: slot.song_leader,
                  link: slot.link,
                  notes: slot.notes,
                };
                queueChange(
                  { kind: "lineup", eventId, submittedBy: user.name, slots: [{ slotOrder: slot.slotOrder, values, expected }] },
                  `Key ${shownKey} · ${slot.song_title} · ${eventTitle}`,
                );
                setShift(0);
                toast.success(`${slot.song_title} is now in ${shownKey}${savedNote()}`);
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-4 text-sm font-semibold text-gold-foreground"
            >
              <Save className="size-4" aria-hidden /> Save {shownKey} as the lineup key
            </button>
          )}
          {canEditSong && (
            <button
              type="button"
              onClick={() => setEditingSong(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold hover:bg-muted"
            >
              <PencilLine className="size-4" aria-hidden /> {song?.chordpro ? "Edit chord chart" : "Add chord chart"}
            </button>
          )}
        </div>
      ) : null}

      {sheet && (
        <div className="mt-5 overflow-x-auto rounded-2xl bg-background p-4 ring-1 ring-foreground/5">
          <ChordSheetView sheet={sheet} />
        </div>
      )}
      <SongEditorDialog
        open={editingSong}
        onOpenChange={setEditingSong}
        song={
          song ?? { title: slot.song_title, artist: slot.artist_version, defaultKey: slot.key, chordsUrl: "", lyrics: "", chordpro: "" }
        }
      />
    </article>
  );
}

export function ChordsPanel({
  slots,
  songs,
  eventId,
  eventTitle,
  locked = false,
}: {
  slots: LineupSlot[];
  songs: Song[];
  eventId: string;
  eventTitle: string;
  locked?: boolean;
}) {
  const withSongs = slots.filter((s) => s.song_title);
  if (withSongs.length === 0) {
    return (
      <EmptyState icon={Guitar} title="No songs yet">
        Chords and keys show up here once the lineup is filled in.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {withSongs.map((s) => (
        <SlotChords key={s.id} slot={s} song={findSong(songs, s.song_title)} eventId={eventId} eventTitle={eventTitle} locked={locked} />
      ))}
    </div>
  );
}
