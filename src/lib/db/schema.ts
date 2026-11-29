import type { SlotField } from "../constants";

/** Tab names in the "P&W Song Lineup + Database" spreadsheet. Never rename. */
export const TABS = {
  songLineup: "Song Lineup",
  events: "Events",
  lineup: "Lineup",
  users: "Users",
  availability: "Availability",
  songs: "Songs",
  /** Visible app-owned tab: paste or import (File → Import) rows here, then import them from Admin → Songs. */
  songImport: "Song Import",
  /** Hidden app-owned tab: roles and their permissions (managed by admins). */
  roles: "Roles",
  /** Hidden app-owned tab: service types and their default song slots. */
  serviceTypes: "ServiceTypes",
  /** Hidden app-owned tab: phones that turned on reminders (Web Push subscriptions). */
  pushSubscriptions: "PushSubscriptions",
  /** Hidden app-owned tab: reminders already sent, so a retry never sends twice. */
  reminderLog: "ReminderLog",
  /** Hidden app-owned tab for persistent login rate limiting. */
  loginThrottle: "LoginThrottle",
} as const;

export const HEADERS = {
  events: ["id", "date", "year", "month", "event_type", "title", "worship_leader", "status", "updated_at"],
  lineup: [
    "id",
    "event_id",
    "date",
    "year",
    "month",
    "event_type",
    "event_title",
    "slot_order",
    "slot",
    "song_title",
    "artist_version",
    "key",
    "song_leader",
    "link",
    "notes",
    "submitted_by",
    "slides_ready",
    "updated_at",
  ],
  users: ["id", "name", "role", "pin_hash", "active"],
  availability: ["id", "event_id", "user_id", "status", "note", "updated_at"],
  songs: ["title", "artist", "default_key", "chords_url", "lyrics", "chordpro"],
  /** Same columns as the song library, plus a status the app fills in. */
  songImport: ["title", "artist", "default_key", "chords_url", "lyrics", "chordpro", "import_status"],
  roles: ["id", "label", "color", "permissions", "show_on_login"],
  serviceTypes: ["id", "label", "color", "default_slots"],
  loginThrottle: ["key", "failures", "window_start", "locked_until"],
  pushSubscriptions: ["id", "user_id", "endpoint", "p256dh", "auth", "device", "created_at"],
  reminderLog: ["key", "sent_at", "recipients"],
} as const;

/**
 * Where each slot field lives on a "Song Lineup" slot row (B–H). The runtime
 * cell map (parsed from the "Lineup" formulas) is authoritative; this is used
 * only when laying out brand-new blocks.
 */
export const SONG_LINEUP_FIELD_COLUMN: Record<SlotField, number> = {
  song_title: 1,
  artist_version: 2,
  key: 3,
  song_leader: 4,
  link: 5,
  notes: 6,
  submitted_by: 7,
};

/** "Song Lineup" block layout. */
export const BLOCK = {
  /** Columns A–H. */
  width: 8,
  /** Header row: A:D merged title, E label, F:H merged worship leader input. */
  titleMerge: { start: 0, end: 4 },
  leaderLabelCol: 4,
  leaderInputMerge: { start: 5, end: 8 },
  leaderLabel: "Worship Leader:",
  slotCount: 6,
} as const;

export const MONTH_BANNER_RE = /^(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)\s+(\d{4})$/;
