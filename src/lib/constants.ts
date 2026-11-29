export const APP_NAME = "P&W Lineup";
export const TIMEZONE = "Asia/Manila";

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

export const EVENT_TYPES = ["Sunday Service", "Sambang Gabi", "Special"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_STATUSES = ["draft", "published"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const ROLES = ["worship_leader", "musician", "media", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const LOGIN_ROLES = ["worship_leader", "musician", "media"] as const satisfies readonly Role[];

export const ROLE_LABELS: Record<Role, string> = {
  worship_leader: "Worship Leader",
  musician: "Musician",
  media: "Media",
  admin: "Admin",
};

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
