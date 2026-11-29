"use client";

import { Music, Plus } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import type { Song } from "@/lib/db/types";
import { cn } from "@/lib/utils";

/** Accessible song-title autocomplete over the library, with "add new" inline. */
export function SongCombobox({
  value,
  onChange,
  onPick,
  songs,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (song: Song) => void;
  songs: Song[];
  label: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const q = value.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return songs.slice(0, 8);
    const starts = songs.filter((s) => s.title.toLowerCase().startsWith(q));
    const contains = songs.filter(
      (s) => !s.title.toLowerCase().startsWith(q) && (s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)),
    );
    return [...starts, ...contains].slice(0, 8);
  }, [q, songs]);
  const exact = songs.some((s) => s.title.toLowerCase() === q);
  const showAdd = q.length > 0 && !exact;
  const total = matches.length + (showAdd ? 1 : 0);

  const choose = (i: number) => {
    if (i < matches.length) onPick(matches[i]);
    setOpen(false);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-label={label}
        aria-expanded={open && total > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && total > 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        value={value}
        placeholder="Song title"
        className="h-12 rounded-xl text-base font-medium"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120);
        }}
        onKeyDown={(e) => {
          if (!open || total === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % total);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + total) % total);
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(active);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && total > 0 && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-2xl bg-popover p-1 shadow-xl ring-1 ring-foreground/10"
          onMouseDown={() => blurTimer.current && clearTimeout(blurTimer.current)}
        >
          {matches.map((s, i) => (
            <li
              key={s.title}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2", active === i && "bg-muted")}
            >
              <Music className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.title}</span>
                {s.artist && <span className="block truncate text-xs text-muted-foreground">{s.artist}</span>}
              </span>
              {s.defaultKey && <span className="font-mono text-xs font-bold text-gold-text">{s.defaultKey}</span>}
            </li>
          ))}
          {showAdd && (
            <li
              id={`${id}-opt-${matches.length}`}
              role="option"
              aria-selected={active === matches.length}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(matches.length)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-gold-text",
                active === matches.length && "bg-muted",
              )}
            >
              <Plus className="size-4 shrink-0" aria-hidden />
              <span>
                Add “<strong>{value.trim()}</strong>” as a new song
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
