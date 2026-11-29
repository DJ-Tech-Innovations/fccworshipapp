import { randomUUID } from "node:crypto";
import type { sheets_v4 } from "googleapis";
import { SLOT_FIELDS } from "../constants";
import { nowManilaIso } from "../time";
import { indexToCol as colLetter, quoteSheet } from "./a1";
import { invalidate, TAGS } from "./cache";
import { getCellMap, invalidateCellMap } from "./cellmap";
import { defaultMirrorFormula, retargetFormula } from "./formula";
import { SONG_LINEUP_FIELD_COLUMN, TABS } from "./schema";
import { batchGetRanges, batchUpdate, forgetSheetProps, getSheetProps } from "./sheets";
import type { Cell } from "./table";
import { NotFoundError, StructureError } from "./types";

type CellData = sheets_v4.Schema$CellData;

function cellData(v: Cell): CellData {
  if (typeof v === "number") return { userEnteredValue: { numberValue: v } };
  if (typeof v === "boolean") return { userEnteredValue: { boolValue: v } };
  const s = v === null || v === undefined ? "" : String(v);
  if (s === "") return {};
  return s.startsWith("=") ? { userEnteredValue: { formulaValue: s } } : { userEnteredValue: { stringValue: s } };
}
const text = (s: string): CellData => (s === "" ? {} : { userEnteredValue: { stringValue: s } });

export interface DesiredSlot {
  /** Existing slot id (keeps its song), or undefined for a new empty slot. */
  id?: string;
  name: string;
}

/**
 * Changes a service's song slots in ONE all-or-nothing batch:
 *  - rename / reorder: slot names and their songs are rewritten in the new order
 *    (a song moves with its slot, including "slides ready");
 *  - add: rows are inserted inside the block (formatted like its other slot rows)
 *    with new Lineup rows whose formulas point at them;
 *  - remove: the block's last rows and their Lineup rows are deleted.
 * Formulas elsewhere follow the inserted/deleted rows automatically.
 */
export async function updateEventSlots(eventId: string, desired: DesiredSlot[]): Promise<void> {
  if (desired.length === 0) throw new StructureError("A service needs at least one song slot.");
  const map = await getCellMap(true);
  const ev = map.events[eventId];
  if (!ev) throw new NotFoundError("That service no longer exists in the sheet.");

  const current = Object.entries(ev.slots)
    .map(([order, c]) => ({ order: Number(order), ...c }))
    .sort((a, b) => a.refs.song_title.row - b.refs.song_title.row);
  if (current.length === 0) throw new StructureError("This service has no slots linked to the sheet.");
  const firstRow = current[0].refs.song_title.row;
  if (current.some((c, i) => c.refs.song_title.row !== firstRow + i)) {
    throw new StructureError("This service's slot rows aren't next to each other on Song Lineup.");
  }

  const ids = new Set(current.map((c) => c.slotId));
  const seen = new Set<string>();
  for (const d of desired) {
    if (!d.id) continue;
    if (!ids.has(d.id)) throw new NotFoundError("A slot was removed meanwhile. Sync and try again.");
    if (seen.has(d.id)) throw new StructureError("The same slot appears twice.");
    seen.add(d.id);
  }

  // Current songs (Song Lineup A:H for the block) and Lineup rows (raw values).
  const n = current.length;
  const m = desired.length;
  const sl = quoteSheet(TABS.songLineup);
  const ln = quoteSheet(TABS.lineup);
  const lastCol = Math.max(...Object.values(map.lineupCols)) + 1;
  const grids = await batchGetRanges(
    [`${sl}!A${firstRow}:H${firstRow + n - 1}`, ...current.map((c) => `${ln}!A${c.lineupRow}:${colLetter(lastCol - 1)}${c.lineupRow}`)],
    "FORMULA",
  );
  const blockValues = grids[0];
  const lineupRowValues = grids.slice(1).map((g) => g[0] ?? []);
  const col = map.lineupCols;
  const slidesOf = (i: number) => {
    const v = lineupRowValues[i][col.slides_ready];
    return v === true || String(v ?? "").toLowerCase() === "true";
  };
  const contentOf = (id: string) => {
    const i = current.findIndex((c) => c.slotId === id);
    const row = blockValues[i] ?? [];
    return { fields: SLOT_FIELDS.map((f) => row[SONG_LINEUP_FIELD_COLUMN[f]] ?? ""), slides: slidesOf(i) };
  };
  const contents = desired.map((d) => (d.id ? contentOf(d.id) : { fields: SLOT_FIELDS.map(() => ""), slides: false }));

  const props = await getSheetProps(true);
  const slProps = props[TABS.songLineup];
  const lnProps = props[TABS.lineup];
  if (!slProps || !lnProps) throw new StructureError("Song Lineup and Lineup tabs are required.");
  const now = nowManilaIso();
  const requests: sheets_v4.Schema$Request[] = [];
  const updateRow = (sheetId: number, row: number, colIndex: number, values: CellData[]) =>
    requests.push({
      updateCells: { start: { sheetId, rowIndex: row - 1, columnIndex: colIndex }, rows: [{ values }], fields: "userEnteredValue" },
    });

  // 1) Add rows inside the block, formatted like its first slot row.
  if (m > n) {
    const at = firstRow + n;
    requests.push({
      insertDimension: {
        range: { sheetId: slProps.sheetId, dimension: "ROWS", startIndex: at - 1, endIndex: at - 1 + (m - n) },
        inheritFromBefore: true,
      },
    });
    for (let r = at; r < at + (m - n); r++) {
      requests.push({
        copyPaste: {
          source: { sheetId: slProps.sheetId, startRowIndex: firstRow - 1, endRowIndex: firstRow, startColumnIndex: 0, endColumnIndex: 8 },
          destination: { sheetId: slProps.sheetId, startRowIndex: r - 1, endRowIndex: r, startColumnIndex: 0, endColumnIndex: 8 },
          pasteType: "PASTE_FORMAT",
        },
      });
    }
  }

  // 2) Song Lineup: names + songs in the new order.
  desired.forEach((d, j) => updateRow(slProps.sheetId, firstRow + j, 0, [text(d.name), ...contents[j].fields.map(cellData)]));

  // 3) Lineup: existing rows get their new name/order/slides; new rows are appended.
  const plain = (row: number, values: Record<string, Cell>) => {
    for (const [name, v] of Object.entries(values)) if (col[name] !== undefined) updateRow(lnProps.sheetId, row, col[name], [cellData(v)]);
  };
  desired
    .slice(0, Math.min(n, m))
    .forEach((d, j) => plain(current[j].lineupRow, { slot: d.name, slot_order: j + 1, slides_ready: contents[j].slides, updated_at: now }));
  if (m > n) {
    const templateRow = lineupRowValues[0];
    let next = map.lastRow.lineup + 1;
    const needed = next + (m - n) - 1;
    if (needed > lnProps.rowCount)
      requests.push({ appendDimension: { sheetId: lnProps.sheetId, dimension: "ROWS", length: needed - lnProps.rowCount + 20 } });
    for (let j = n; j < m; j++) {
      const target = firstRow + j;
      const values: Cell[] = [...templateRow];
      while (values.length < lastCol) values.push("");
      const set = (name: string, v: Cell) => {
        if (col[name] !== undefined) values[col[name]] = v;
      };
      set("id", randomUUID());
      set("slot_order", j + 1);
      set("slot", desired[j].name);
      set("slides_ready", false);
      set("updated_at", now);
      for (const f of SLOT_FIELDS) {
        const ref = { col: SONG_LINEUP_FIELD_COLUMN[f], row: target };
        const tpl = map.templates.fields[f];
        set(f, tpl ? retargetFormula(tpl, TABS.songLineup, ref) : defaultMirrorFormula(TABS.songLineup, ref));
      }
      updateRow(lnProps.sheetId, next, 0, values.map(cellData));
      next++;
    }
  }
  if (map.eventsCols.updated_at !== undefined) {
    const evProps = props[TABS.events];
    if (evProps) updateRow(evProps.sheetId, ev.eventsRow, map.eventsCols.updated_at, [cellData(now)]);
  }

  // 4) Remove extra rows last (Lineup bottom-up so earlier row numbers stay valid).
  if (m < n) {
    requests.push({
      deleteDimension: { range: { sheetId: slProps.sheetId, dimension: "ROWS", startIndex: firstRow + m - 1, endIndex: firstRow + n - 1 } },
    });
    for (const row of current
      .slice(m)
      .map((c) => c.lineupRow)
      .sort((a, b) => b - a)) {
      requests.push({ deleteDimension: { range: { sheetId: lnProps.sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row } } });
    }
  }

  try {
    await batchUpdate(requests);
  } finally {
    invalidateCellMap();
    forgetSheetProps();
    invalidate(TAGS.lineup);
  }
}
