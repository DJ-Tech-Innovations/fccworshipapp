import { createHash } from "node:crypto";
import type { StoredSubscription } from "../reminders";
import { nowManilaIso } from "../time";
import { quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { appendRows, batchWriteValues, deleteRows, readTables } from "./sheets";
import { HEADERS, TABS } from "./schema";
import { rowFromRecord, str } from "./table";

/** Short, stable id for a push endpoint (endpoints are long URLs). */
const endpointId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 24);

async function subscriptionsTable() {
  await ensureBootstrapped();
  return (await readTables([TABS.pushSubscriptions]))[TABS.pushSubscriptions];
}

export async function listSubscriptions(): Promise<StoredSubscription[]> {
  const t = await subscriptionsTable();
  return t.rows
    .filter((r) => str(t, r, "endpoint") && str(t, r, "user_id"))
    .map((r) => ({
      id: str(t, r, "id"),
      userId: str(t, r, "user_id"),
      endpoint: str(t, r, "endpoint"),
      p256dh: str(t, r, "p256dh"),
      auth: str(t, r, "auth"),
    }));
}

/**
 * Saves this phone for reminders. One row per phone: if the phone was saved
 * before (even for someone else who used it), it now belongs to this user.
 */
export async function saveSubscription(input: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device: string;
}): Promise<void> {
  const t = await subscriptionsTable();
  const headers = t.headers.length ? t.headers : [...HEADERS.pushSubscriptions];
  const id = endpointId(input.endpoint);
  const record = {
    id,
    user_id: input.userId,
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    device: input.device,
    created_at: nowManilaIso(),
  };
  const rows = t.rows.filter((r) => str(t, r, "endpoint") === input.endpoint);
  const [row, ...dupes] = rows;
  if (row) {
    const same = str(t, row, "user_id") === input.userId && str(t, row, "p256dh") === input.p256dh && str(t, row, "auth") === input.auth;
    if (!same) {
      await batchWriteValues([
        {
          range: `${quoteSheet(TABS.pushSubscriptions)}!A${row.sheetRow}`,
          values: [rowFromRecord(headers, { ...record, created_at: str(t, row, "created_at") || record.created_at })],
        },
      ]);
    }
    if (dupes.length)
      await deleteRows(
        TABS.pushSubscriptions,
        dupes.map((r) => r.sheetRow),
      );
    return;
  }
  await appendRows(TABS.pushSubscriptions, [rowFromRecord(headers, record)]);
}

/** Removes phones by endpoint (turned off, signed out, or expired at the push service). */
export async function removeSubscriptions(endpoints: string[], onlyForUser?: string): Promise<number> {
  if (endpoints.length === 0) return 0;
  const t = await subscriptionsTable();
  const set = new Set(endpoints);
  const rows = t.rows
    .filter((r) => set.has(str(t, r, "endpoint")) && (!onlyForUser || str(t, r, "user_id") === onlyForUser))
    .map((r) => r.sheetRow);
  await deleteRows(TABS.pushSubscriptions, rows);
  return rows.length;
}

/* ───────────────────────── Reminder log ───────────────────────── */

export async function sentReminderKeys(): Promise<Set<string>> {
  await ensureBootstrapped();
  const t = (await readTables([TABS.reminderLog]))[TABS.reminderLog];
  return new Set(t.rows.map((r) => str(t, r, "key")).filter(Boolean));
}

export async function logReminders(entries: { key: string; recipients: number }[]): Promise<void> {
  if (entries.length === 0) return;
  const at = nowManilaIso();
  await appendRows(
    TABS.reminderLog,
    entries.map((e) => rowFromRecord([...HEADERS.reminderLog], { key: e.key, sent_at: at, recipients: e.recipients })),
  );
}
