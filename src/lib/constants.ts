export const APP_NAME = "P&W Lineup";
/** Shown on the loading screen. */
export const CHURCH_NAME = "FCC Bugayong";
/** The church logo. Replace public/brand/logo.svg (or point this at a .png) to change it. */
export const LOGO_SRC = "/brand/logo.svg";
export const TIMEZONE = "Asia/Manila";

/** The standard slots, used as defaults for the built-in service types. */
export const SLOT_NAMES = [
  "Intercessory Prayer Song",
  "Praise 1",
  "Worship 1",
  "Offertory Song",
  "Last Supper Song",
  "Victory Song",
] as const;
export type SlotName = (typeof SLOT_NAMES)[number];

/** Editable per-slot fields, in "Song Lineup" column order B–H. */
export const SLOT_FIELDS = ["song_title", "artist_version", "key", "song_leader", "link", "notes", "submitted_by"] as const;
export type SlotField = (typeof SLOT_FIELDS)[number];

/** Built-in service types. Admins can add more (stored in the hidden "ServiceTypes" tab). */
export const EVENT_TYPES = ["Sunday Service", "Sambang Gabi", "Special"] as const;
/** A service type's name, e.g. "Sunday Service" or an admin-added "Youth Service". */
export type EventType = string;

/** Limits for a service's song slots. */
export const MAX_SLOTS = 15;
export const MAX_SLOT_NAME = 60;

export const EVENT_STATUSES = ["draft", "published"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/**
 * A role id, e.g. "worship_leader" or "sound_tech". Roles are managed by
 * admins and stored in the hidden "Roles" tab (see lib/auth/permissions.ts).
 */
export type Role = string;
export const ADMIN_ROLE = "admin";
export const BUILT_IN_ROLES = ["worship_leader", "musician", "media", ADMIN_ROLE] as const;
export const ROLE_ID_RE = /^[a-z][a-z0-9_]{1,39}$/;

/** "Sound Tech" → "sound_tech" */
export function roleIdFromLabel(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "r_$1")
    .slice(0, 40);
}

export const AVAILABILITY_STATUSES = ["available", "maybe", "unavailable"] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Fallback key list, used only if the sheet's Key dropdown can't be read. */
export const DEFAULT_KEYS = [
  "C",
  "C#",
  "Db",
  "D",
  "D#",
  "Eb",
  "E",
  "F",
  "F#",
  "Gb",
  "G",
  "G#",
  "Ab",
  "A",
  "A#",
  "Bb",
  "B",
  "Cm",
  "C#m",
  "Dm",
  "D#m",
  "Ebm",
  "Em",
  "Fm",
  "F#m",
  "Gm",
  "G#m",
  "Abm",
  "Am",
  "A#m",
  "Bbm",
  "Bm",
] as const;

/** Sambang Gabi runs nightly Dec 14–23. */
export const SAMBANG_GABI_START_DAY = 14;
export const SAMBANG_GABI_END_DAY = 23;
