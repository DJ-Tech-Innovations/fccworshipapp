import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { DEFAULT_KEYS } from "../constants";
import { parseAvailability, parseEvents, parseLineup, parseRoles, parseServiceTypes, parseSongs, parseUsers } from "./parse";
import type { ServiceType } from "../service-types";
import type { RoleDef } from "../auth/permissions";
import { readTables } from "./sheets";
import { ensureBootstrapped } from "./bootstrap";
import { TABS } from "./schema";
import { sheetsTransport } from "./client";
import { quoteSheet } from "./a1";
import type { Availability, LineupEvent, LineupSlot, Song, User } from "./types";

/**
 * Server-side read cache (~30s) for Sheets data. Every repository write calls
 * `invalidate()` for the tags it touched, so the next read is fresh. Direct
 * edits in Google Sheets show up once the 30s lifetime lapses (or on a manual
 * refresh, which also invalidates).
 */
export const TAGS = {
  lineup: "sheet:lineup",
  songs: "sheet:songs",
  users: "sheet:users",
  availability: "sheet:availability",
  keys: "sheet:keys",
  roles: "sheet:roles",
  serviceTypes: "sheet:service-types",
} as const;
export type CacheTag = (typeof TAGS)[keyof typeof TAGS];

export function invalidate(...tags: CacheTag[]): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // Outside a Next.js request (e.g. the seed script) there's no cache to clear.
    }
  }
}

export interface LineupSnapshot {
  events: LineupEvent[];
  slots: LineupSlot[];
  fetchedAt: number;
}

export async function getLineupSnapshot(): Promise<LineupSnapshot> {
  "use cache";
  cacheTag(TAGS.lineup);
  cacheLife({ stale: 30, revalidate: 30, expire: 120 });
  const tables = await readTables([TABS.events, TABS.lineup]);
  return {
    events: parseEvents(tables[TABS.events]),
    slots: parseLineup(tables[TABS.lineup]),
    fetchedAt: Date.now(),
  };
}

export async function getSongsSnapshot(): Promise<Song[]> {
  "use cache";
  cacheTag(TAGS.songs);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  await ensureBootstrapped();
  const tables = await readTables([TABS.songs]);
  return parseSongs(tables[TABS.songs]);
}

/** Users without PIN hashes — safe to cache and to send to the client. */
export async function getUsersSnapshot(): Promise<User[]> {
  "use cache";
  cacheTag(TAGS.users);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  await ensureBootstrapped();
  const tables = await readTables([TABS.users]);
  return parseUsers(tables[TABS.users]).map((u) => ({ id: u.id, name: u.name, role: u.role, active: u.active }));
}

export async function getRolesSnapshot(): Promise<RoleDef[]> {
  "use cache";
  cacheTag(TAGS.roles);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  // Errors are thrown (never cached); getRoles() decides what to fall back to.
  await ensureBootstrapped();
  const tables = await readTables([TABS.roles]);
  return parseRoles(tables[TABS.roles]);
}

export async function getServiceTypesSnapshot(): Promise<ServiceType[]> {
  "use cache";
  cacheTag(TAGS.serviceTypes);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  // Errors are thrown (never cached); getServiceTypes() decides the fallback.
  await ensureBootstrapped();
  const tables = await readTables([TABS.serviceTypes]);
  return parseServiceTypes(tables[TABS.serviceTypes]);
}

export async function getAvailabilitySnapshot(): Promise<Availability[]> {
  "use cache";
  cacheTag(TAGS.availability);
  cacheLife({ stale: 30, revalidate: 30, expire: 120 });
  await ensureBootstrapped();
  const tables = await readTables([TABS.availability]);
  return parseAvailability(tables[TABS.availability]);
}

/**
 * The Key dropdown options, read from the data validation on the first Key
 * cell under the column headers in "Song Lineup", so the app's picker matches
 * the sheet exactly.
 */
export async function getKeyOptions(): Promise<string[]> {
  "use cache";
  cacheTag(TAGS.keys);
  cacheLife("hours");
  const res = await (
    await sheetsTransport()
  ).get({
    ranges: [`${quoteSheet(TABS.songLineup)}!D9:D60`],
    fields: "sheets.data.rowData.values.dataValidation",
  });
  const rows = res.sheets?.[0]?.data?.[0]?.rowData ?? [];
  for (const row of rows) {
    const condition = row.values?.[0]?.dataValidation?.condition;
    if (condition?.type === "ONE_OF_LIST" && condition.values?.length) {
      const keys = condition.values.map((v) => v.userEnteredValue ?? "").filter(Boolean);
      if (keys.length) return keys;
    }
  }
  return [...DEFAULT_KEYS];
}
