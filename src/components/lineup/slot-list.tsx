"use client";

import { ExternalLink, FileMusic, ListOrdered, Mic, PencilLine, PlayCircle, Plus, StickyNote } from "lucide-react";
import { useState } from "react";
import { EditSlotsDialog } from "@/components/editor/edit-slots-dialog";
import { SlotEditDialog } from "@/components/editor/slot-edit-dialog";
import { KeyBadge } from "@/components/app/bits";
import type { EventWithSlots, LineupSlot, Song } from "@/lib/db/types";
import { findSong } from "@/lib/queries";
import { cn } from "@/lib/utils";

function isYoutube(url: string) {
  return /youtu\.?be/i.test(url);
}

export function SlotLinks({ slot, song, size = "md" }: { slot: LineupSlot; song?: Song; size?: "md" | "lg" }) {
  const big = size === "lg";
  const cls = cn(
    "inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition active:scale-[0.98]",
    big ? "min-h-12 px-4 text-base" : "min-h-11 px-3 text-sm",
  );
  return (
    <div className="flex flex-wrap gap-2">
      {slot.link && (
        <a
          href={slot.link}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(cls, "bg-primary text-primary-foreground hover:bg-primary/90")}
        >
          {isYoutube(slot.link) ? <PlayCircle className="size-4" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}
          {isYoutube(slot.link) ? "YouTube" : "Lyrics / Link"}
        </a>
      )}
      {song?.chordsUrl && (
        <a
          href={song.chordsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(cls, "bg-gold text-gold-foreground hover:bg-gold/90")}
        >
          <FileMusic className="size-4" aria-hidden /> Chords
        </a>
      )}
    </div>
  );
}

/**
 * The service's songs. With `editableEvent` (leaders, before the service is
 * done) each slot can be edited in place and the slots themselves changed.
 */
export function SlotList({ slots, songs, editableEvent }: { slots: LineupSlot[]; songs: Song[]; editableEvent?: EventWithSlots }) {
  const [editing, setEditing] = useState<LineupSlot | null>(null);
  const [slotsOpen, setSlotsOpen] = useState(false);
  return (
    <>
      {editableEvent && (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => setSlotsOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-card px-4 text-sm font-semibold hover:bg-muted"
          >
            <ListOrdered className="size-4" aria-hidden /> Edit slots
          </button>
        </div>
      )}
      <ol className="space-y-3">
        {slots.map((s) => {
          const song = findSong(songs, s.song_title);
          return (
            <li key={s.id} className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
                  {s.slotOrder}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold tracking-wide text-gold-text uppercase">{s.slot}</p>
                    {editableEvent && s.song_title && (
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="-mt-2 -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`Edit ${s.slot}`}
                      >
                        <PencilLine className="size-4" aria-hidden /> Edit
                      </button>
                    )}
                  </div>
                  {s.song_title ? (
                    <>
                      <div className="mt-0.5 flex items-start justify-between gap-3">
                        <p className="text-lg leading-snug font-semibold">{s.song_title}</p>
                        <KeyBadge value={s.key} className="text-base" />
                      </div>
                      {s.artist_version && <p className="text-sm text-muted-foreground">{s.artist_version}</p>}
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {s.song_leader && (
                          <span className="inline-flex items-center gap-1.5">
                            <Mic className="size-3.5 text-muted-foreground" aria-hidden /> {s.song_leader}
                          </span>
                        )}
                        {s.submitted_by && <span className="text-muted-foreground">Submitted by {s.submitted_by}</span>}
                      </div>
                      {s.notes && (
                        <p className="mt-2 flex gap-2 rounded-xl bg-cream px-3 py-2 text-sm text-cream-foreground">
                          <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
                          <span className="whitespace-pre-line">{s.notes}</span>
                        </p>
                      )}
                      {(s.link || song?.chordsUrl) && (
                        <div className="mt-3">
                          <SlotLinks slot={s} song={song} />
                        </div>
                      )}
                    </>
                  ) : editableEvent ? (
                    <button
                      type="button"
                      onClick={() => setEditing(s)}
                      className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed px-4 text-sm font-semibold hover:bg-muted"
                    >
                      <Plus className="size-4" aria-hidden /> Add song
                    </button>
                  ) : (
                    <p className="mt-1 text-muted-foreground italic">No song yet</p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {editableEvent && editing && (
        <SlotEditDialog slot={editing} eventId={editableEvent.id} eventTitle={editableEvent.title} onClose={() => setEditing(null)} />
      )}
      {editableEvent && slotsOpen && (
        <EditSlotsDialog event={editableEvent} onClose={() => setSlotsOpen(false)} onSaved={() => setSlotsOpen(false)} />
      )}
    </>
  );
}
