import { type ServiceType, joinSlots } from "../service-types";
import { quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { invalidate, TAGS } from "./cache";
import { appendRows, batchWriteValues, deleteRows, readTables } from "./sheets";
import { HEADERS, TABS } from "./schema";
import { rowFromRecord, str } from "./table";
import { NotFoundError } from "./types";

const toRecord = (t: ServiceType) => ({ id: t.id, label: t.label.trim(), color: t.color, default_slots: joinSlots(t.defaultSlots) });

async function typesTable() {
  await ensureBootstrapped();
  return (await readTables([TABS.serviceTypes]))[TABS.serviceTypes];
}

/** Adds a service type or updates the one with the same id. */
export async function upsertServiceType(type: ServiceType): Promise<"created" | "updated"> {
  const t = await typesTable();
  const headers = t.headers.length ? t.headers : [...HEADERS.serviceTypes];
  const row = t.rows.find((r) => str(t, r, "id") === type.id);
  if (row) {
    await batchWriteValues([
      { range: `${quoteSheet(TABS.serviceTypes)}!A${row.sheetRow}`, values: [rowFromRecord(headers, toRecord(type))] },
    ]);
  } else {
    await appendRows(TABS.serviceTypes, [rowFromRecord(headers, toRecord(type))]);
  }
  invalidate(TAGS.serviceTypes);
  return row ? "updated" : "created";
}

export async function deleteServiceType(id: string): Promise<void> {
  const t = await typesTable();
  const rows = t.rows.filter((r) => str(t, r, "id") === id).map((r) => r.sheetRow);
  if (rows.length === 0) throw new NotFoundError("Service type not found.");
  await deleteRows(TABS.serviceTypes, rows);
  invalidate(TAGS.serviceTypes);
}
