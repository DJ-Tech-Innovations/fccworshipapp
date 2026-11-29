import type { AvailabilityStatus, EventStatus, EventType, Role, SlotField } from "../constants";

export type SlotValues = Record<SlotField, string>;

export interface LineupEvent {
  id: string;
  date: string;
  year: number;
  month: number;
  eventType: EventType;
  title: string;
  worshipLeader: string;
  status: EventStatus;
  updatedAt: string;
}

export interface LineupSlot extends SlotValues {
  id: string;
  eventId: string;
  slotOrder: number;
  slot: string;
  slidesReady: boolean;
  updatedAt: string;
}

export interface EventWithSlots extends LineupEvent {
  slots: LineupSlot[];
}

export interface Song {
  title: string;
  artist: string;
  defaultKey: string;
  chordsUrl: string;
  lyrics: string;
  chordpro: string;
}

export interface User {
  id: string;
  name: string;
  role: Role;
  active: boolean;
}

/** Only ever used server-side for PIN verification; never sent to the client. */
export interface UserWithHash extends User {
  pinHash: string;
}

export interface Availability {
  id: string;
  eventId: string;
  userId: string;
  status: AvailabilityStatus;
  note: string;
  updatedAt: string;
}

export interface SongUsage {
  title: string;
  count: number;
  dates: { date: string; eventId: string; eventTitle: string; slot: string }[];
  lastUsed: string | null;
}

/** One slot change submitted by the lineup editor. */
export interface SlotPatch {
  slotOrder: number;
  values: Omit<SlotValues, "submitted_by">;
  /** The values the user loaded (all 7 fields) — used for conflict detection. */
  expected: SlotValues;
}

export class ConflictError extends Error {
  constructor(message = "Someone else edited this — reload to see the latest.") {
    super(message);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class StructureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StructureError";
  }
}
