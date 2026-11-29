import { StructureError } from "./types";

export type Cell = string | number | boolean | null | undefined;

export interface TableRow {
  /** 1-based sheet row number. */
  sheetRow: number;
  cells: Cell[];
}

export interface Table {
  tab: string;
  headers: string[];
  idx: Record<string, number>;
  rows: TableRow[];
}

/** Turns a values grid (row 1 = headers) into a header-indexed table. */
export function toTable(tab: string, values: Cell[][] | null | undefined): Table {
  const grid = values ?? [];
  const headers = (grid[0] ?? []).map((h) => String(h ?? "").trim());
  const idx: Record<string, number> = {};
  headers.forEach((h, i) => {
    if (h && idx[h] === undefined) idx[h] = i;
  });
  const rows: TableRow[] = [];
  for (let i = 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    if (cells.every((c) => c === "" || c === null || c === undefined)) continue;
    rows.push({ sheetRow: i + 1, cells });
  }
  return { tab, headers, idx, rows };
}

export function requireColumns(table: Table, names: readonly string[]): void {
  const missing = names.filter((n) => table.idx[n] === undefined);
  if (missing.length) {
    throw new StructureError(`Tab "${table.tab}" is missing column(s): ${missing.join(", ")}`);
  }
}

export function colOf(table: Table, name: string): number {
  const i = table.idx[name];
  if (i === undefined) throw new StructureError(`Tab "${table.tab}" is missing column "${name}"`);
  return i;
}

export function raw(table: Table, row: TableRow, name: string): Cell {
  const i = table.idx[name];
  return i === undefined ? undefined : row.cells[i];
}

/** Formula errors Sheets shows instead of a value (e.g. a reference to deleted rows). */
const SHEET_ERROR_RE = /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!|SPILL!|CALC!|LOADING\.\.\.)$/i;

export function isSheetError(v: Cell): boolean {
  return typeof v === "string" && SHEET_ERROR_RE.test(v.trim());
}

/** A cell as trimmed text. Formula errors read as empty, so "#REF!" never reaches the app. */
export function str(table: Table, row: TableRow, name: string): string {
  const v = raw(table, row, name);
  if (v === null || v === undefined || isSheetError(v)) return "";
  return String(v).trim();
}

export function num(table: Table, row: TableRow, name: string): number {
  const v = raw(table, row, name);
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : 0;
}

export function bool(table: Table, row: TableRow, name: string): boolean {
  const v = raw(table, row, name);
  if (typeof v === "boolean") return v;
  return ["true", "yes", "y", "1", "✓", "x"].includes(
    String(v ?? "")
      .trim()
      .toLowerCase(),
  );
}

/** Builds a full row in header order from a partial record. */
export function rowFromRecord(headers: string[], record: Record<string, Cell>): Cell[] {
  return headers.map((h) => (h in record ? (record[h] ?? "") : ""));
}

export function normalizeText(v: unknown): string {
  return String(v ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
}
