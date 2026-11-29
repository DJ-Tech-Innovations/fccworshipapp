"use client";

import { ChevronRight, Music4, PencilLine, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState, KeyBadge, PageHeader } from "@/components/app/bits";
import { useCan } from "@/components/app/session-context";
import { SongEditorDialog } from "@/components/lineup/song-editor-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEvents, useSongs } from "@/hooks/queries";
import type { Song, SongUsage } from "@/lib/db/types";
import { findSong, songHistory } from "@/lib/queries";
import { daysBetween, formatLongDate, formatShortDate } from "@/lib/time";
import { cn } from "@/lib/utils";

type Sort = "count" | "recent" | "az";

const EMPTY_SONG: Song = { title: "", artist: "", defaultKey: "", chordsUrl: "", lyrics: "", chordpro: "" };

export function SongsView() {
  const canEdit = useCan("songs:edit");
  const { data, isPending } = useEvents();
  const { data: songs = [] } = useSongs();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("count");
  const [selected, setSelected] = useState<SongUsage | null>(null);
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);

  // Only services that already happened (or today) count as "used".
  const history = useMemo(() => (data ? songHistory(data.events, data.today) : []), [data]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = term ? history.filter((h) => h.title.toLowerCase().includes(term)) : history;
    return [...list].sort((a, b) =>
      sort === "count"
        ? b.count - a.count
        : sort === "recent"
          ? (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "")
          : a.title.localeCompare(b.title),
    );
  }, [history, q, sort]);
  const unused = useMemo(() => {
    const used = new Set(history.map((h) => h.title.toLowerCase()));
    const term = q.trim().toLowerCase();
    return songs.filter((s) => !used.has(s.title.toLowerCase()) && (!term || s.title.toLowerCase().includes(term)));
  }, [songs, history, q]);

  return (
    <div>
      <PageHeader
        title="Song history"
        subtitle="How often each song has been used — to keep the setlist fresh"
        action={
          canEdit ? (
            <button
              type="button"
              onClick={() => setEditing({ song: EMPTY_SONG, isNew: true })}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              <Plus className="size-4" aria-hidden /> Add song
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search songs"
            className="h-11 rounded-xl pl-9 text-base"
            aria-label="Search songs"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="h-11 w-[8.5rem] rounded-xl border border-input bg-background px-3 text-base sm:w-44"
          aria-label="Sort by"
        >
          <option value="count">Most used</option>
          <option value="recent">Recently used</option>
          <option value="az">A–Z</option>
        </select>
      </div>

      {isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : shown.length === 0 && unused.length === 0 ? (
        <EmptyState icon={Music4} title={q ? "No songs match" : "No songs used yet"}>
          {q ? "Try a different title." : "Once services happen, their songs are counted here."}
        </EmptyState>
      ) : (
        <>
          <ul className="grid gap-2 lg:grid-cols-2">
            {shown.map((h) => {
              const recentDays = h.lastUsed && data ? daysBetween(h.lastUsed, data.today) : null;
              const fresh = recentDays !== null && recentDays <= 21;
              return (
                <li key={h.title}>
                  <button
                    type="button"
                    onClick={() => setSelected(h)}
                    className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left shadow-sm ring-1 ring-foreground/5 hover:ring-gold/50"
                  >
                    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                      <span className="text-lg leading-none font-bold">{h.count}</span>
                      <span className="text-[10px]">{h.count === 1 ? "time" : "times"}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{h.title}</span>
                      <span className={cn("block text-sm text-muted-foreground", fresh && "font-medium text-warning")}>
                        Last used {h.lastUsed ? formatShortDate(h.lastUsed) : "—"}
                        {recentDays !== null && ` · ${recentDays === 0 ? "today" : `${recentDays} days ago`}`}
                      </span>
                    </span>
                    <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          {unused.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground uppercase">In the library, not used yet</h2>
              <ul className="flex flex-wrap gap-2">
                {unused.map((s) => (
                  <li key={s.title}>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setEditing({ song: s, isNew: false })}
                      className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm ring-1 ring-foreground/10 enabled:hover:ring-gold"
                    >
                      {s.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl">{selected.title}</DialogTitle>
                <DialogDescription>
                  Used {selected.count} {selected.count === 1 ? "time" : "times"}
                </DialogDescription>
              </DialogHeader>
              {(() => {
                const song = findSong(songs, selected.title);
                return (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {song?.artist && <span className="text-muted-foreground">{song.artist}</span>}
                    {song?.defaultKey && <KeyBadge value={song.defaultKey} />}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing({ song: song ?? { ...EMPTY_SONG, title: selected.title }, isNew: false });
                          setSelected(null);
                        }}
                        className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-semibold hover:bg-muted"
                      >
                        <PencilLine className="size-4" aria-hidden /> Edit song
                      </button>
                    )}
                  </div>
                );
              })()}
              <ul className="divide-y">
                {selected.dates.map((d) => (
                  <li key={`${d.eventId}-${d.slot}`}>
                    <Link
                      href={`/events/${d.eventId}`}
                      className="flex min-h-12 items-center justify-between gap-3 py-2 hover:text-gold-text"
                    >
                      <span>
                        <span className="block font-medium">{formatLongDate(d.date, true)}</span>
                        <span className="block text-sm text-muted-foreground">
                          {d.eventTitle} · {d.slot}
                        </span>
                      </span>
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>

      {editing && (
        <SongEditorDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          song={editing.song}
          titleEditable={editing.isNew}
          renamable={!editing.isNew}
        />
      )}
    </div>
  );
}
