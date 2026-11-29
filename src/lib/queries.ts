import type { EventType } from "./constants";
import type { EventWithSlots, LineupEvent, LineupSlot, Song, SongUsage } from "./db/types";

/** Pure query helpers shared by the server repository and client UI. */

export interface EventFilter {
  year?: number;
  month?: number;
  eventType?: EventType;
  from?: string;
  to?: string;
  q?: string;
}

export function joinEvents(events: LineupEvent[], slots: LineupSlot[]): EventWithSlots[] {
  const byEvent = new Map<string, LineupSlot[]>();
  for (const s of slots) {
    const list = byEvent.get(s.eventId) ?? [];
    list.push(s);
    byEvent.set(s.eventId, list);
  }
  return events
    .map((e) => ({ ...e, slots: (byEvent.get(e.id) ?? []).sort((a, b) => a.slotOrder - b.slotOrder) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

export function filterEvents(events: EventWithSlots[], f: EventFilter): EventWithSlots[] {
  const q = f.q?.trim().toLowerCase();
  return events.filter((e) => {
    if (f.year && e.year !== f.year) return false;
    if (f.month && e.month !== f.month) return false;
    if (f.eventType && e.eventType !== f.eventType) return false;
    if (f.from && e.date < f.from) return false;
    if (f.to && e.date > f.to) return false;
    if (q && !e.slots.some((s) => s.song_title.toLowerCase().includes(q))) return false;
    return true;
  });
}

/** A service is done (and locked) once its date has passed in Asia/Manila. */
export function isDone(event: { date: string }, today: string): boolean {
  return event.date < today;
}

export function upcomingEvents(events: EventWithSlots[], today: string): EventWithSlots[] {
  return events.filter((e) => e.date >= today);
}

export function songHistory(events: EventWithSlots[], onOrBefore?: string): SongUsage[] {
  const map = new Map<string, SongUsage>();
  for (const e of events) {
    if (onOrBefore && e.date > onOrBefore) continue;
    for (const s of e.slots) {
      const title = s.song_title.trim();
      if (!title) continue;
      const key = title.toLowerCase();
      const usage = map.get(key) ?? { title, count: 0, dates: [], lastUsed: null };
      usage.count += 1;
      usage.dates.push({ date: e.date, eventId: e.id, eventTitle: e.title, slot: s.slot });
      if (!usage.lastUsed || e.date > usage.lastUsed) usage.lastUsed = e.date;
      map.set(key, usage);
    }
  }
  return [...map.values()]
    .map((u) => ({ ...u, dates: u.dates.sort((a, b) => b.date.localeCompare(a.date)) }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

/** Library songs plus any titles used in lineups but not yet in "Songs". */
export function mergeSongCatalog(songs: Song[], slots: LineupSlot[]): Song[] {
  const out = new Map<string, Song>();
  for (const s of songs) out.set(s.title.toLowerCase(), s);
  for (const s of slots) {
    const title = s.song_title.trim();
    if (!title || out.has(title.toLowerCase())) continue;
    out.set(title.toLowerCase(), {
      title,
      artist: s.artist_version,
      defaultKey: s.key,
      chordsUrl: "",
      lyrics: "",
      chordpro: "",
    });
  }
  return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function findSong(songs: Song[], title: string): Song | undefined {
  const key = title.trim().toLowerCase();
  return key ? songs.find((s) => s.title.toLowerCase() === key) : undefined;
}
