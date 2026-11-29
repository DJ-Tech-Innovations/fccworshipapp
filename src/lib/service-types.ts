import { EVENT_TYPES, SLOT_NAMES } from "./constants";
import type { RoleColor } from "./auth/permissions";

/**
 * A service type: its name (stored in Events.event_type), a badge colour and
 * the song slots a new service of this type starts with. Admins manage these
 * in Admin → Service types; they live in the hidden "ServiceTypes" tab.
 */
export interface ServiceType {
  id: string;
  label: string;
  color: RoleColor;
  defaultSlots: string[];
}

export const DEFAULT_SERVICE_TYPES: ServiceType[] = [
  { id: "sunday_service", label: "Sunday Service", color: "slate", defaultSlots: [...SLOT_NAMES] },
  { id: "sambang_gabi", label: "Sambang Gabi", color: "gold", defaultSlots: [...SLOT_NAMES] },
  { id: "special", label: "Special", color: "purple", defaultSlots: [...SLOT_NAMES] },
];

export const BUILT_IN_TYPE_LABELS: readonly string[] = EVENT_TYPES;

export function findServiceType(types: ServiceType[], label: string): ServiceType | undefined {
  const key = label.trim().toLowerCase();
  return types.find((t) => t.label.toLowerCase() === key);
}

/** Default slots for a type (falls back to the standard six). */
export function defaultSlotsFor(types: ServiceType[], label: string): string[] {
  const slots = findServiceType(types, label)?.defaultSlots;
  return slots && slots.length ? slots : [...SLOT_NAMES];
}

/** Slot lists are stored in one cell, one name per line. */
export function joinSlots(slots: string[]): string {
  return slots
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
}

export function splitSlots(value: string): string[] {
  return value
    .split(/\r?\n|\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}
