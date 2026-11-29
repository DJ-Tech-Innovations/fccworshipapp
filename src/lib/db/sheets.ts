import type { sheets_v4 } from "googleapis";
import { quoteSheet } from "./a1";
import { sheetsTransport } from "./client";
import { HEADERS, TABS } from "./schema";
import { type Cell, toTable, type Table } from "./table";

/**
 * Low-level, uncached Sheets access. Every function here is a single API call
 * (or one batch). Higher layers decide what to cache.
 */

export interface SheetProps {
  sheetId: number;
  title: string;
  hidden: boolean;
  rowCount: number;
  columnCount: number;
  frozenRowCount: number;
  frozenColumnCount: number;
}

type Render = "FORMATTED_VALUE" | "FORMULA" | "UNFORMATTED_VALUE";

let propsCache: { at: number; sheets: Record<string, SheetProps> } | null = null;
const PROPS_TTL_MS = 5 * 60_000;

export async function getSheetProps(force = false): Promise<Record<string, SheetProps>> {
  if (!force && propsCache && Date.now() - propsCache.at < PROPS_TTL_MS) return propsCache.sheets;
  const res = await (
    await sheetsTransport()
  ).get({
    fields: "sheets.properties(sheetId,title,hidden,gridProperties(rowCount,columnCount,frozenRowCount,frozenColumnCount))",
  });
  const sheets: Record<string, SheetProps> = {};
  for (const s of res.sheets ?? []) {
    const p = s.properties;
    if (!p?.title || p.sheetId === undefined || p.sheetId === null) continue;
    sheets[p.title] = {
      sheetId: p.sheetId,
      title: p.title,
      hidden: Boolean(p.hidden),
      rowCount: p.gridProperties?.rowCount ?? 1000,
      columnCount: p.gridProperties?.columnCount ?? 26,
      frozenRowCount: p.gridProperties?.frozenRowCount ?? 0,
      frozenColumnCount: p.gridProperties?.frozenColumnCount ?? 0,
    };
  }
  propsCache = { at: Date.now(), sheets };
  return sheets;
}

export function forgetSheetProps(): void {
  propsCache = null;
}

/** Reads whole tabs in one batchGet. Missing tabs come back as empty grids. */
export async function batchGetTabs(tabs: string[], render: Render = "FORMATTED_VALUE"): Promise<Record<string, Cell[][]>> {
  const res = await (await sheetsTransport()).valuesBatchGet({ ranges: tabs.map((t) => quoteSheet(t)), valueRenderOption: render });
  const out: Record<string, Cell[][]> = {};
  tabs.forEach((t, i) => {
    out[t] = (res.valueRanges?.[i]?.values as Cell[][] | undefined) ?? [];
  });
  return out;
}

export async function readTables(tabs: string[], render: Render = "FORMATTED_VALUE"): Promise<Record<string, Table>> {
  const grids = await batchGetTabs(tabs, render);
  return Object.fromEntries(tabs.map((t) => [t, toTable(t, grids[t])]));
}

/** Reads arbitrary A1 ranges in one call; returns one grid per range. */
export async function batchGetRanges(ranges: string[], render: Render = "FORMATTED_VALUE"): Promise<Cell[][][]> {
  if (ranges.length === 0) return [];
  const res = await (await sheetsTransport()).valuesBatchGet({ ranges, valueRenderOption: render });
  return ranges.map((_, i) => (res.valueRanges?.[i]?.values as Cell[][] | undefined) ?? []);
}

export interface ValueWrite {
  range: string;
  values: Cell[][];
}

/**
 * Writes literal values (RAW — user text is never interpreted as a formula).
 * One API call regardless of how many ranges.
 */
export async function batchWriteValues(data: ValueWrite[]): Promise<void> {
  if (data.length === 0) return;
  await (await sheetsTransport()).valuesBatchUpdate(data);
}

export async function appendRows(tab: string, rows: Cell[][]): Promise<void> {
  if (rows.length === 0) return;
  await (await sheetsTransport()).valuesAppend(`${quoteSheet(tab)}!A1`, rows);
}

export async function batchUpdate(requests: sheets_v4.Schema$Request[]): Promise<sheets_v4.Schema$BatchUpdateSpreadsheetResponse> {
  return (await sheetsTransport()).batchUpdate(requests);
}

/** Deletes data rows (1-based) from a plain app tab, bottom-up in one batch. */
export async function deleteRows(tab: string, sheetRows: number[]): Promise<void> {
  if (sheetRows.length === 0) return;
  const props = (await getSheetProps())[tab];
  if (!props) return;
  const sorted = [...new Set(sheetRows)].sort((a, b) => b - a);
  await batchUpdate(
    sorted.map((row) => ({
      deleteDimension: {
        range: { sheetId: props.sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row },
      },
    })),
  );
  forgetSheetProps();
}

const APP_TABS: { title: string; headers: readonly string[]; hidden: boolean }[] = [
  { title: TABS.songs, headers: HEADERS.songs, hidden: false },
  { title: TABS.roles, headers: HEADERS.roles, hidden: true },
  { title: TABS.serviceTypes, headers: HEADERS.serviceTypes, hidden: true },
  { title: TABS.loginThrottle, headers: HEADERS.loginThrottle, hidden: true },
  { title: TABS.pushSubscriptions, headers: HEADERS.pushSubscriptions, hidden: true },
  { title: TABS.reminderLog, headers: HEADERS.reminderLog, hidden: true },
  { title: TABS.users, headers: HEADERS.users, hidden: false },
  { title: TABS.availability, headers: HEADERS.availability, hidden: false },
  { title: TABS.songImport, headers: HEADERS.songImport, hidden: false },
];

let ensured = false;

/**
 * Creates any missing app-owned tabs ("Songs", hidden "LoginThrottle" etc., plus
 * Users/Availability if someone deleted them) with headers.
 * Never touches existing tabs. Returns the titles it created.
 */
export async function ensureAppTabs(): Promise<string[]> {
  if (ensured) return [];
  const props = await getSheetProps(true);
  const missing = APP_TABS.filter((t) => !props[t.title]);
  if (missing.length > 0) {
    await batchUpdate(
      missing.map((t) => ({
        addSheet: {
          properties: {
            title: t.title,
            hidden: t.hidden,
            gridProperties: { rowCount: 200, columnCount: t.headers.length, frozenRowCount: 1 },
          },
        },
      })),
    );
    await batchWriteValues(missing.map((t) => ({ range: `${quoteSheet(t.title)}!A1`, values: [[...t.headers]] })));
    forgetSheetProps();
  }
  ensured = true;
  return missing.map((t) => t.title);
}
