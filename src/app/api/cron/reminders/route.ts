import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAvailability, getEvents, getUsers, listSubscriptions, logReminders, removeSubscriptions, sentReminderKeys } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { pushConfigured, sendPush } from "@/lib/push";
import { REMINDER_KINDS, type ReminderKind, buildReminder, recipientsFor, reminderDate, reminderKey } from "@/lib/reminders";
import { todayManila } from "@/lib/time";

/**
 * Scheduled by Vercel Cron (vercel.json):
 *   ?kind=eve      7:00 PM Manila — services happening tomorrow
 *   ?kind=morning  6:00 AM Manila — services happening today
 * Each service gets each reminder once; a retried run skips what was sent.
 */
export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = serverEnv().CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const kind = new URL(req.url).searchParams.get("kind") as ReminderKind | null;
  if (!kind || !REMINDER_KINDS.includes(kind)) return NextResponse.json({ error: "kind must be eve or morning" }, { status: 400 });
  if (!pushConfigured()) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });

  const date = reminderDate(kind, todayManila());
  const { events } = await getEvents({ from: date, to: date });
  const due = events.filter((e) => e.date === date);
  if (due.length === 0) return NextResponse.json({ kind, date, services: 0 });

  const [sent, subscriptions, users, availability] = await Promise.all([
    sentReminderKeys(),
    listSubscriptions(),
    getUsers(undefined, true),
    getAvailability(due.map((e) => e.id)),
  ]);

  const log: { key: string; recipients: number }[] = [];
  const gone = new Set<string>();
  const report: { event: string; sent: number; failed: number; skipped?: string }[] = [];
  for (const event of due) {
    const key = reminderKey(event.id, kind, date);
    if (sent.has(key)) {
      report.push({ event: event.title, sent: 0, failed: 0, skipped: "already sent" });
      continue;
    }
    const to = recipientsFor(event.id, subscriptions, users, availability).filter((s) => !gone.has(s.endpoint));
    const r = await sendPush(to, buildReminder(event, kind));
    r.gone.forEach((e) => gone.add(e));
    // If every send failed (push service hiccup), leave it unlogged so a retry can deliver it.
    if (r.sent > 0 || r.failed === 0) log.push({ key, recipients: r.sent });
    report.push({ event: event.title, sent: r.sent, failed: r.failed });
  }

  await logReminders(log);
  if (gone.size) await removeSubscriptions([...gone]);
  return NextResponse.json({ kind, date, services: due.length, removedExpired: gone.size, report });
}
