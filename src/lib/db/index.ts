import "server-only";
import type { Role } from "../constants";
import { filterEvents, joinEvents, mergeSongCatalog, songHistory, type EventFilter } from "../queries";
import {
  getAvailabilitySnapshot,
  getKeyOptions,
  getLineupSnapshot,
  getRolesSnapshot,
  getServiceTypesSnapshot,
  getSongsSnapshot,
  getUsersSnapshot,
  invalidate,
  TAGS,
} from "./cache";
import type { EventWithSlots, SlotPatch, Song, SongUsage, User } from "./types";
import { DEFAULT_ROLES, type RoleDef } from "../auth/permissions";
import { DEFAULT_SERVICE_TYPES, type ServiceType } from "../service-types";
import { saveSlots as saveSlotsImpl } from "./lineup-writes";

/**
 * Repository: the only module the app talks to for data. Everything behind it
 * is Google Sheets today; swapping in Postgres/Supabase means reimplementing
 * these functions with the same signatures.
 */

export type * from "./types";
export { ConflictError, NotFoundError, StructureError } from "./types";

/* ───────────── Reads (cached ~30s, invalidated on every write) ───────────── */

export async function getEvents(filter: EventFilter = {}): Promise<{ events: EventWithSlots[]; fetchedAt: number }> {
  const snap = await getLineupSnapshot();
  return { events: filterEvents(joinEvents(snap.events, snap.slots), filter), fetchedAt: snap.fetchedAt };
}

export async function getEvent(id: string): Promise<EventWithSlots | null> {
  const { events } = await getEvents();
  return events.find((e) => e.id === id) ?? null;
}

export async function getLineup(eventId: string) {
  return (await getEvent(eventId))?.slots ?? [];
}

export async function getSongs(): Promise<Song[]> {
  const [songs, snap] = await Promise.all([getSongsSnapshot(), getLineupSnapshot()]);
  return mergeSongCatalog(songs, snap.slots);
}

export async function getSongHistory(onOrBefore?: string): Promise<SongUsage[]> {
  const { events } = await getEvents();
  return songHistory(events, onOrBefore);
}

export async function getUsers(role?: Role, includeInactive = false): Promise<User[]> {
  const users = await getUsersSnapshot();
  return users.filter((u) => (includeInactive || u.active) && (!role || u.role === role)).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * All roles (built-in + created by admins), from the hidden "Roles" tab. If the
 * tab can't be read right now, the standard roles are used for this request
 * only (not cached), so a hiccup never locks anyone out or sticks around.
 */
export async function getRoles(): Promise<RoleDef[]> {
  try {
    return await getRolesSnapshot();
  } catch (err) {
    console.warn("[roles] using the standard roles for now:", err instanceof Error ? err.message : err);
    return DEFAULT_ROLES;
  }
}

/** Service types (built-in + added by admins). Falls back to the built-ins for this request only. */
export async function getServiceTypes(): Promise<ServiceType[]> {
  try {
    return await getServiceTypesSnapshot();
  } catch (err) {
    console.warn("[service types] using the built-in types for now:", err instanceof Error ? err.message : err);
    return DEFAULT_SERVICE_TYPES;
  }
}

export async function getAvailability(eventIds?: string[]) {
  const all = await getAvailabilitySnapshot();
  if (!eventIds) return all;
  const set = new Set(eventIds);
  return all.filter((a) => set.has(a.eventId));
}

export { getKeyOptions };

/** Forces fresh reads on the next request (manual "refresh"). */
export function refreshAll(): void {
  invalidate(TAGS.lineup, TAGS.songs, TAGS.availability, TAGS.users, TAGS.roles, TAGS.serviceTypes);
}

/* ───────────────────────────── Writes ───────────────────────────── */

export { saveSlots, setWorshipLeader, setEventStatus, setSlidesReady, renameSongInLineups } from "./lineup-writes";
export { createEvents, duplicateLineup } from "./events-create";
export type { CreateEventsResult } from "./events-create";
export { upsertSong, addMissingSongs, deleteSong, importSongs, importSongsFromTab, renameSong, syncSongLibrary } from "./songs";
export type { ImportSummary, LibrarySyncResult, TabImportResult } from "./songs";
export { upsertRole, deleteRole } from "./roles";
export { upsertServiceType, deleteServiceType } from "./service-types";
export { updateEventSlots } from "./slot-structure";
export { addUser, updateUser, getUserWithHash, listUsersWithHash, setAvailability, getThrottle, putThrottle } from "./people";

/** Saves a single slot (the editor normally saves all six via `saveSlots`). */
export async function updateSlot(eventId: string, patch: SlotPatch, submittedBy: string) {
  return saveSlotsImpl(eventId, [patch], submittedBy);
}

export { setEventStatus as publishEvent } from "./lineup-writes";
export { listSubscriptions, saveSubscription, removeSubscriptions, sentReminderKeys, logReminders } from "./push";
