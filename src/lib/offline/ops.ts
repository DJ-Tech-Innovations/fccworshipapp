import type { AvailabilityStatus, EventStatus } from "../constants";
import type { Availability, EventWithSlots, SlotValues, Song } from "../db/types";

/**
 * Offline-first changes. Every edit made in the app is stored on the device as
 * an "op" in the outbox and applied to the local data right away. Nothing is
 * sent to the sheet until the user taps Sync. Pure functions only — storage
 * and network live in store.ts / sync.ts.
 */

export type EditableSlot = Omit<SlotValues, "submitted_by">;

export type Op =
  | {
      kind: "lineup";
      eventId: string;
      submittedBy: string;
      slots: { slotOrder: number; values: EditableSlot; expected: SlotValues }[];
      leader?: { value: string; expected: string };
      publish?: boolean;
    }
  | { kind: "status"; eventId: string; status: EventStatus }
  | { kind: "availability"; eventId: string; userId: string; status: AvailabilityStatus; note: string }
  | { kind: "slides"; eventId: string; slotId: string; ready: boolean }
  | { kind: "song"; song: Song };

export interface OutboxItem {
  id: string;
  op: Op;
  /** Short human description, e.g. "Lineup · Sunday 12". */
  label: string;
  createdAt: number;
  /** Set when the last sync couldn't apply this change. */
  error?: { code: string; message: string };
}

/* ─────────────────────────── Coalescing ─────────────────────────── */

function sameTarget(a: Op, b: Op): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "lineup":
    case "status":
      return a.eventId === (b as typeof a).eventId;
    case "availability":
      return a.eventId === (b as typeof a).eventId && a.userId === (b as typeof a).userId;
    case "slides":
      return a.slotId === (b as typeof a).slotId;
    case "song":
      return a.song.title.trim().toLowerCase() === (b as typeof a).song.title.trim().toLowerCase();
  }
}

/**
 * Adds an op, merging it with a pending op for the same thing. For lineups the
 * FIRST op's `expected` values (what the sheet had) are kept, so conflict
 * detection still compares against the sheet, not against an unsynced edit.
 */
export function enqueue(items: OutboxItem[], item: OutboxItem): OutboxItem[] {
  const index = items.findIndex((i) => !i.error && sameTarget(i.op, item.op));
  if (index < 0) return [...items, item];
  const prev = items[index];
  let op: Op = item.op;
  if (prev.op.kind === "lineup" && item.op.kind === "lineup") {
    const slots = new Map(prev.op.slots.map((s) => [s.slotOrder, s]));
    for (const s of item.op.slots) {
      const old = slots.get(s.slotOrder);
      slots.set(s.slotOrder, { slotOrder: s.slotOrder, values: s.values, expected: old ? old.expected : s.expected });
    }
    op = {
      ...item.op,
      slots: [...slots.values()].sort((a, b) => a.slotOrder - b.slotOrder),
      leader: item.op.leader
        ? { value: item.op.leader.value, expected: prev.op.leader ? prev.op.leader.expected : item.op.leader.expected }
        : prev.op.leader,
      publish: Boolean(prev.op.publish || item.op.publish),
    };
  }
  const next = [...items];
  next[index] = { ...item, id: prev.id, createdAt: prev.createdAt, op };
  return next;
}

/* ──────────────────── Applying ops to local data ──────────────────── */

export interface EventsData {
  events: EventWithSlots[];
  fetchedAt: number;
  today: string;
}

export interface TeamEntryData {
  userId: string;
  name: string;
  role: string;
  status: AvailabilityStatus | "no_response";
  note: string;
}

export interface AvailabilityData {
  mine: Availability[];
  team: { users: { id: string; name: string; role: string }[]; byEvent: Record<string, TeamEntryData[]> } | null;
}

export function applyToEvents(base: EventsData, items: OutboxItem[]): EventsData {
  let events = base.events;
  for (const { op } of items) {
    if (op.kind === "lineup") {
      events = events.map((e) => {
        if (e.id !== op.eventId) return e;
        const byOrder = new Map(op.slots.map((s) => [s.slotOrder, s.values]));
        return {
          ...e,
          worshipLeader: op.leader ? op.leader.value.trim() : e.worshipLeader,
          status: op.publish ? "published" : e.status,
          slots: e.slots.map((s) => {
            const v = byOrder.get(s.slotOrder);
            if (!v) return s;
            const changed = (Object.keys(v) as (keyof EditableSlot)[]).some((k) => v[k].trim() !== s[k].trim());
            if (!changed) return s;
            return { ...s, ...v, submitted_by: v.song_title.trim() ? op.submittedBy : "" };
          }),
        };
      });
    } else if (op.kind === "status") {
      events = events.map((e) => (e.id === op.eventId ? { ...e, status: op.status } : e));
    } else if (op.kind === "slides") {
      events = events.map((e) =>
        e.id !== op.eventId ? e : { ...e, slots: e.slots.map((s) => (s.id === op.slotId ? { ...s, slidesReady: op.ready } : s)) },
      );
    }
  }
  return events === base.events ? base : { ...base, events };
}

export function applyToAvailability(base: AvailabilityData, items: OutboxItem[]): AvailabilityData {
  let { mine, team } = base;
  for (const { op } of items) {
    if (op.kind !== "availability") continue;
    mine = [
      ...mine.filter((a) => a.eventId !== op.eventId),
      { id: "pending", eventId: op.eventId, userId: op.userId, status: op.status, note: op.note, updatedAt: "" },
    ];
    if (team) {
      const me = team.users.find((u) => u.id === op.userId);
      if (me) {
        const list =
          team.byEvent[op.eventId] ??
          team.users.map((u) => ({ userId: u.id, name: u.name, role: u.role, status: "no_response" as const, note: "" }));
        team = {
          ...team,
          byEvent: {
            ...team.byEvent,
            [op.eventId]: list.map((x) => (x.userId === op.userId ? { ...x, status: op.status, note: op.note } : x)),
          },
        };
      }
    }
  }
  return { mine, team };
}

export function applyToSongs(base: Song[], items: OutboxItem[]): Song[] {
  let songs = base;
  for (const { op } of items) {
    if (op.kind !== "song") continue;
    const key = op.song.title.trim().toLowerCase();
    const existing = songs.find((s) => s.title.toLowerCase() === key);
    songs = existing
      ? songs.map((s) => (s === existing ? { ...existing, ...op.song, title: existing.title } : s))
      : [...songs, op.song].sort((a, b) => a.title.localeCompare(b.title));
  }
  return songs;
}

/** Rebuilds a conflicting lineup op against the sheet's current values ("keep mine"). */
export function rebaseLineup(item: OutboxItem, base: EventsData): OutboxItem {
  const op = item.op;
  if (op.kind !== "lineup") return item;
  const event = base.events.find((e) => e.id === op.eventId);
  if (!event) return item;
  return {
    ...item,
    error: undefined,
    op: {
      ...op,
      slots: op.slots.map((s) => {
        const current = event.slots.find((x) => x.slotOrder === s.slotOrder);
        if (!current) return s;
        const expected: SlotValues = {
          song_title: current.song_title,
          artist_version: current.artist_version,
          key: current.key,
          song_leader: current.song_leader,
          link: current.link,
          notes: current.notes,
          submitted_by: current.submitted_by,
        };
        return { ...s, expected };
      }),
      leader: op.leader ? { value: op.leader.value, expected: event.worshipLeader } : undefined,
    },
  };
}
