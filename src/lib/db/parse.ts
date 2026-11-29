import {
  AVAILABILITY_STATUSES,
  type AvailabilityStatus,
  EVENT_TYPES,
  type EventType,
  MAX_SLOTS,
  MONTH_NAMES,
  ROLE_ID_RE,
  type Role,
  SLOT_NAMES,
  roleIdFromLabel,
} from "../constants";
import { DEFAULT_SERVICE_TYPES, type ServiceType, splitSlots } from "../service-types";
import { DEFAULT_ROLES, PERMISSION_IDS, type Permission, ROLE_COLORS, type RoleColor, type RoleDef } from "../auth/permissions";
import { isIsoDate, parseIsoDate } from "../time";
import { HEADERS } from "./schema";
import { bool, num, requireColumns, str, type Table } from "./table";
import type { Availability, LineupEvent, LineupSlot, Song, UserWithHash } from "./types";

/** Accepts 12, "12", "December", "Dec" → 12; falls back to the date's month. */
export function parseMonth(value: string, date: string): number {
  const n = Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  const lower = value.toLowerCase();
  const byName = MONTH_NAMES.findIndex((m) => lower && m.toLowerCase().startsWith(lower.slice(0, 3)));
  if (byName >= 0) return byName + 1;
  return isIsoDate(date) ? parseIsoDate(date).month : 0;
}

/** Built-in names are normalised; anything else is an admin-added type, kept as typed. */
export function parseEventType(value: string): EventType {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  const exact = EVENT_TYPES.find((t) => t.toLowerCase() === lower);
  if (exact) return exact;
  if (!trimmed) return "Special";
  if (lower === "sambang gabi" || lower === "sambanggabi") return "Sambang Gabi";
  if (lower === "sunday" || lower === "sunday service") return "Sunday Service";
  return trimmed;
}

/** Service types from the hidden "ServiceTypes" tab; built-ins fall back to defaults. */
export function parseServiceTypes(t: Table): ServiceType[] {
  const fromSheet: ServiceType[] = [];
  if (t.headers.length) {
    requireColumns(t, HEADERS.serviceTypes);
    for (const r of t.rows) {
      const label = str(t, r, "label");
      if (!label || fromSheet.some((x) => x.label.toLowerCase() === label.toLowerCase())) continue;
      const color = str(t, r, "color").toLowerCase();
      fromSheet.push({
        id: str(t, r, "id") || roleIdFromLabel(label),
        label,
        color: (ROLE_COLORS as readonly string[]).includes(color) ? (color as RoleColor) : "slate",
        defaultSlots: splitSlots(str(t, r, "default_slots")).slice(0, MAX_SLOTS),
      });
    }
  }
  const missing = DEFAULT_SERVICE_TYPES.filter((d) => !fromSheet.some((x) => x.label.toLowerCase() === d.label.toLowerCase()));
  return [...fromSheet, ...missing].map((x) => (x.defaultSlots.length ? x : { ...x, defaultSlots: [...SLOT_NAMES] }));
}

/** Dates may come back as text "YYYY-MM-DD"; tolerate a few common variants. */
export function parseDate(value: string): string {
  const v = value.trim();
  if (isIsoDate(v)) return v;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (slash) {
    const iso = `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}`;
    if (isIsoDate(iso)) return iso;
  }
  return v;
}

export function parseEvents(t: Table): LineupEvent[] {
  requireColumns(t, HEADERS.events);
  return t.rows
    .filter((r) => str(t, r, "id"))
    .map((r) => {
      const date = parseDate(str(t, r, "date"));
      return {
        id: str(t, r, "id"),
        date,
        year: num(t, r, "year") || (isIsoDate(date) ? parseIsoDate(date).year : 0),
        month: parseMonth(str(t, r, "month"), date),
        eventType: parseEventType(str(t, r, "event_type")),
        title: str(t, r, "title"),
        worshipLeader: str(t, r, "worship_leader"),
        status: str(t, r, "status").toLowerCase() === "published" ? "published" : "draft",
        updatedAt: str(t, r, "updated_at"),
      } satisfies LineupEvent;
    });
}

export function parseLineup(t: Table): LineupSlot[] {
  requireColumns(t, HEADERS.lineup);
  return t.rows
    .filter((r) => str(t, r, "id") && str(t, r, "event_id"))
    .map((r) => ({
      id: str(t, r, "id"),
      eventId: str(t, r, "event_id"),
      slotOrder: num(t, r, "slot_order"),
      slot: str(t, r, "slot"),
      song_title: str(t, r, "song_title"),
      artist_version: str(t, r, "artist_version"),
      key: str(t, r, "key"),
      song_leader: str(t, r, "song_leader"),
      link: str(t, r, "link"),
      notes: str(t, r, "notes"),
      submitted_by: str(t, r, "submitted_by"),
      slidesReady: bool(t, r, "slides_ready"),
      updatedAt: str(t, r, "updated_at"),
    }));
}

export function parseSongs(t: Table): Song[] {
  requireColumns(t, HEADERS.songs);
  return t.rows
    .filter((r) => str(t, r, "title"))
    .map((r) => ({
      title: str(t, r, "title"),
      artist: str(t, r, "artist"),
      defaultKey: str(t, r, "default_key"),
      chordsUrl: str(t, r, "chords_url"),
      lyrics: str(t, r, "lyrics"),
      chordpro: str(t, r, "chordpro"),
    }));
}

function parseRole(v: string): Role | null {
  // Accept ids ("worship_leader") and labels typed by hand ("Worship Leader").
  const id = roleIdFromLabel(v);
  return ROLE_ID_RE.test(id) ? id : null;
}

/**
 * Roles from the hidden "Roles" tab. Built-in roles missing from the tab fall
 * back to their defaults, so the app always has its four standard roles.
 */
export function parseRoles(t: Table): RoleDef[] {
  const fromSheet: RoleDef[] = [];
  if (t.headers.length) {
    requireColumns(t, HEADERS.roles);
    for (const r of t.rows) {
      const id = parseRole(str(t, r, "id"));
      if (!id || fromSheet.some((x) => x.id === id)) continue;
      const color = str(t, r, "color").toLowerCase();
      const permissions = str(t, r, "permissions")
        .split(/[,\s]+/)
        .filter((p): p is Permission => (PERMISSION_IDS as readonly string[]).includes(p));
      const showRaw = str(t, r, "show_on_login");
      fromSheet.push({
        id,
        label: str(t, r, "label") || id,
        color: (ROLE_COLORS as readonly string[]).includes(color) ? (color as RoleColor) : "slate",
        permissions,
        showOnLogin: showRaw === "" ? true : bool(t, r, "show_on_login"),
      });
    }
  }
  const missing = DEFAULT_ROLES.filter((d) => !fromSheet.some((r) => r.id === d.id));
  return [...fromSheet, ...missing];
}

export function parseUsers(t: Table): UserWithHash[] {
  requireColumns(t, HEADERS.users);
  const out: UserWithHash[] = [];
  for (const r of t.rows) {
    const role = parseRole(str(t, r, "role"));
    const id = str(t, r, "id");
    if (!id || !role) continue;
    const activeRaw = str(t, r, "active");
    out.push({
      id,
      name: str(t, r, "name"),
      role,
      pinHash: str(t, r, "pin_hash"),
      // Blank "active" counts as active so hand-added rows work.
      active: activeRaw === "" ? true : bool(t, r, "active"),
    });
  }
  return out;
}

export function parseAvailability(t: Table): Availability[] {
  requireColumns(t, HEADERS.availability);
  return t.rows
    .filter((r) => str(t, r, "event_id") && str(t, r, "user_id"))
    .map((r) => {
      const s = str(t, r, "status").toLowerCase();
      return {
        id: str(t, r, "id"),
        eventId: str(t, r, "event_id"),
        userId: str(t, r, "user_id"),
        status: ((AVAILABILITY_STATUSES as readonly string[]).includes(s) ? s : "maybe") as AvailabilityStatus,
        note: str(t, r, "note"),
        updatedAt: str(t, r, "updated_at"),
      };
    });
}
