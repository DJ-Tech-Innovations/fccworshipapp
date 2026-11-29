import { randomUUID } from "node:crypto";
import type { AvailabilityStatus, Role } from "../constants";
import { nowManilaIso } from "../time";
import { indexToCol, quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { invalidate, TAGS } from "./cache";
import { parseUsers } from "./parse";
import { appendRows, batchWriteValues, readTables } from "./sheets";
import { HEADERS, TABS } from "./schema";
import { type Cell, colOf, num, rowFromRecord, str } from "./table";
import { NotFoundError, type UserWithHash } from "./types";

/* ───────────────────────── Users ───────────────────────── */

async function usersTable() {
  await ensureBootstrapped();
  return (await readTables([TABS.users]))[TABS.users];
}

/** Fresh (uncached) read including PIN hashes — server-only, for login/admin. */
export async function listUsersWithHash(): Promise<UserWithHash[]> {
  return parseUsers(await usersTable());
}

export async function getUserWithHash(id: string): Promise<UserWithHash | null> {
  return (await listUsersWithHash()).find((u) => u.id === id) ?? null;
}

export async function addUser(input: { name: string; role: Role; pinHash: string }): Promise<string> {
  const t = await usersTable();
  const id = randomUUID();
  const headers = t.headers.length ? t.headers : [...HEADERS.users];
  await appendRows(TABS.users, [
    rowFromRecord(headers, { id, name: input.name.trim(), role: input.role, pin_hash: input.pinHash, active: true }),
  ]);
  invalidate(TAGS.users);
  return id;
}

export async function updateUser(
  id: string,
  patch: Partial<{ name: string; role: Role; pinHash: string; active: boolean }>,
): Promise<void> {
  const t = await usersTable();
  const row = t.rows.find((r) => str(t, r, "id") === id);
  if (!row) throw new NotFoundError("User not found.");
  const fields: [string, Cell][] = [];
  if (patch.name !== undefined) fields.push(["name", patch.name.trim()]);
  if (patch.role !== undefined) fields.push(["role", patch.role]);
  if (patch.pinHash !== undefined) fields.push(["pin_hash", patch.pinHash]);
  if (patch.active !== undefined) fields.push(["active", patch.active]);
  await batchWriteValues(
    fields.map(([col, value]) => ({
      range: `${quoteSheet(TABS.users)}!${indexToCol(colOf(t, col))}${row.sheetRow}`,
      values: [[value]],
    })),
  );
  invalidate(TAGS.users);
}

/* ─────────────────────── Availability ─────────────────────── */

export async function setAvailability(input: { eventId: string; userId: string; status: AvailabilityStatus; note: string }): Promise<void> {
  await ensureBootstrapped();
  const t = (await readTables([TABS.availability]))[TABS.availability];
  const row = t.rows.find((r) => str(t, r, "event_id") === input.eventId && str(t, r, "user_id") === input.userId);
  const headers = t.headers.length ? t.headers : [...HEADERS.availability];
  const record = {
    id: row ? str(t, row, "id") || randomUUID() : randomUUID(),
    event_id: input.eventId,
    user_id: input.userId,
    status: input.status,
    note: input.note.trim(),
    updated_at: nowManilaIso(),
  };
  if (row) {
    await batchWriteValues([{ range: `${quoteSheet(TABS.availability)}!A${row.sheetRow}`, values: [rowFromRecord(headers, record)] }]);
  } else {
    await appendRows(TABS.availability, [rowFromRecord(headers, record)]);
  }
  invalidate(TAGS.availability);
}

/* ───────────────────── Login throttle ───────────────────── */

export interface ThrottleState {
  failures: number;
  windowStart: number;
  lockedUntil: number;
}

export async function getThrottle(key: string): Promise<{ state: ThrottleState; row: number | null }> {
  await ensureBootstrapped();
  const t = (await readTables([TABS.loginThrottle]))[TABS.loginThrottle];
  const row = t.rows.find((r) => str(t, r, "key") === key);
  if (!row) return { state: { failures: 0, windowStart: 0, lockedUntil: 0 }, row: null };
  return {
    state: {
      failures: num(t, row, "failures"),
      windowStart: num(t, row, "window_start"),
      lockedUntil: num(t, row, "locked_until"),
    },
    row: row.sheetRow,
  };
}

export async function putThrottle(key: string, row: number | null, state: ThrottleState): Promise<void> {
  const values = [[key, state.failures, state.windowStart, state.lockedUntil]];
  if (row) await batchWriteValues([{ range: `${quoteSheet(TABS.loginThrottle)}!A${row}`, values }]);
  else await appendRows(TABS.loginThrottle, values);
}
