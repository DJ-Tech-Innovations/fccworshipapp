import type { Availability, EventWithSlots, User } from "./db/types";
import { addDays, formatLongDate } from "./time";

/**
 * Service reminders sent to phones: the evening before ("eve") and on the
 * morning of the service ("morning"). Pure functions; sending lives in
 * lib/push.ts and the schedule in app/api/cron/reminders.
 */

export const REMINDER_KINDS = ["eve", "morning"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export interface PushPayload {
  title: string;
  body: string;
  /** Page to open when the notification is tapped. */
  url: string;
  /** Same tag replaces an older notification instead of stacking. */
  tag: string;
}

export interface StoredSubscription {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** The service date a reminder run is about. */
export function reminderDate(kind: ReminderKind, today: string): string {
  return kind === "eve" ? addDays(today, 1) : today;
}

/** One key per service, kind and date, so a retried run never sends twice. */
export function reminderKey(eventId: string, kind: ReminderKind, date: string): string {
  return `${eventId}:${kind}:${date}`;
}

export function buildReminder(event: EventWithSlots, kind: ReminderKind): PushPayload {
  const songs = event.slots.map((s) => s.song_title.trim()).filter(Boolean);
  const when = kind === "eve" ? "Tomorrow" : "Today";
  const leader = event.worshipLeader ? `WL ${event.worshipLeader}` : "Worship leader TBA";
  let lineup: string;
  if (songs.length === 0) lineup = "Lineup coming soon";
  else if (songs.length <= 2) lineup = songs.join(", ");
  else lineup = `${songs.slice(0, 2).join(", ")} +${songs.length - 2} more`;
  return {
    title: `${when}: ${event.title}`,
    body: `${formatLongDate(event.date)} · ${leader}\n${lineup}`,
    url: `/events/${event.id}`,
    tag: `${event.id}:${kind}`,
  };
}

/**
 * Phones to notify about one service: active members who turned reminders
 * on, except anyone who said they can't make it.
 */
export function recipientsFor(
  eventId: string,
  subscriptions: StoredSubscription[],
  users: Pick<User, "id" | "active">[],
  availability: Pick<Availability, "eventId" | "userId" | "status">[],
): StoredSubscription[] {
  const active = new Set(users.filter((u) => u.active).map((u) => u.id));
  const out = new Set(availability.filter((a) => a.eventId === eventId && a.status === "unavailable").map((a) => a.userId));
  const seen = new Set<string>();
  return subscriptions.filter((s) => {
    if (!active.has(s.userId) || out.has(s.userId) || seen.has(s.endpoint)) return false;
    seen.add(s.endpoint);
    return true;
  });
}
