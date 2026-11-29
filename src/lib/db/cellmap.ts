import { SLOT_FIELDS, type SlotField } from "../constants";
import type { CellRef } from "./a1";
import { parseFormulaTarget } from "./formula";
import { batchGetTabs } from "./sheets";
import { HEADERS, SONG_LINEUP_FIELD_COLUMN, TABS } from "./schema";
import { type Cell, raw, requireColumns, str, toTable } from "./table";

export interface SlotCells {
  slotId: string;
  /** 1-based row on "Lineup". */
  lineupRow: number;
  slot: string;
  /** Target cell on "Song Lineup" for each field. */
  refs: Record<SlotField, CellRef>;
}

export interface EventCells {
  eventId: string;
  date: string;
  /** 1-based row on "Events". */
  eventsRow: number;
  /** "Song Lineup" header row of this event's block. */
  headerRow: number;
  /** Worship leader input cell (F{headerRow}) — from the Events formula. */
  leaderRef: CellRef | null;
  slots: Record<number, SlotCells>;
}

export interface CellMap {
  builtAt: number;
  events: Record<string, EventCells>;
  /** slot id -> { eventId, slotOrder } */
  slotIndex: Record<string, { eventId: string; slotOrder: number }>;
  /** Column indexes on "Events" / "Lineup" (for plain-value writes). */
  eventsCols: Record<string, number>;
  lineupCols: Record<string, number>;
  /** Existing formulas, reused as templates when appending new rows. */
  templates: {
    leader: string | null;
    fields: Partial<Record<SlotField, string>>;
  };
  /** Highest used row on each tab (1-based). */
  lastRow: { events: number; lineup: number };
}

/**
 * Builds the (event_id, field) -> "Song Lineup" cell map from the FORMULA
 * render of "Events" and "Lineup". Pure: takes grids, returns the map.
 */
export function buildCellMap(eventsGrid: Cell[][], lineupGrid: Cell[][], builtAt = Date.now()): CellMap {
  const ev = toTable(TABS.events, eventsGrid);
  const ln = toTable(TABS.lineup, lineupGrid);
  requireColumns(ev, HEADERS.events);
  requireColumns(ln, HEADERS.lineup);

  const events: Record<string, EventCells> = {};
  const slotIndex: CellMap["slotIndex"] = {};
  const templates: CellMap["templates"] = { leader: null, fields: {} };

  for (const r of ev.rows) {
    const id = str(ev, r, "id");
    if (!id) continue;
    const leaderFormula = raw(ev, r, "worship_leader");
    const leaderRef = parseFormulaTarget(leaderFormula, TABS.songLineup);
    if (leaderRef && !templates.leader) templates.leader = String(leaderFormula);
    events[id] = {
      eventId: id,
      date: str(ev, r, "date"),
      eventsRow: r.sheetRow,
      headerRow: leaderRef?.row ?? 0,
      leaderRef,
      slots: {},
    };
  }

  for (const r of ln.rows) {
    const slotId = str(ln, r, "id");
    const eventId = str(ln, r, "event_id");
    const event = events[eventId];
    if (!slotId || !event) continue;
    const slotOrder = Number(str(ln, r, "slot_order"));
    if (!Number.isInteger(slotOrder) || slotOrder < 1) continue;

    const parsed: Partial<Record<SlotField, CellRef>> = {};
    for (const field of SLOT_FIELDS) {
      const formula = raw(ln, r, field);
      const ref = parseFormulaTarget(formula, TABS.songLineup);
      if (ref) {
        parsed[field] = ref;
        if (!templates.fields[field]) templates.fields[field] = String(formula);
      }
    }
    const anyRef = Object.values(parsed)[0];
    if (!anyRef) continue; // row isn't linked to "Song Lineup" — read-only
    // Fill any field whose formula was hand-edited using the row of its siblings.
    const refs = {} as Record<SlotField, CellRef>;
    for (const field of SLOT_FIELDS) {
      refs[field] = parsed[field] ?? { col: SONG_LINEUP_FIELD_COLUMN[field], row: anyRef.row };
    }
    event.slots[slotOrder] = { slotId, lineupRow: r.sheetRow, slot: str(ln, r, "slot"), refs };
    slotIndex[slotId] = { eventId, slotOrder };
  }

  for (const e of Object.values(events)) {
    if (!e.headerRow) {
      const rows = Object.values(e.slots).map((s) => s.refs.song_title.row);
      if (rows.length) e.headerRow = Math.min(...rows) - 1;
    }
  }

  return {
    builtAt,
    events,
    slotIndex,
    eventsCols: { ...ev.idx },
    lineupCols: { ...ln.idx },
    templates,
    lastRow: {
      events: Math.max(1, ...ev.rows.map((r) => r.sheetRow)),
      lineup: Math.max(1, ...ln.rows.map((r) => r.sheetRow)),
    },
  };
}

const MAP_TTL_MS = 10 * 60_000;
let current: CellMap | null = null;
let inflight: Promise<CellMap> | null = null;

/** Cached cell map; rebuilt after TTL, on demand, or after structural writes. */
export async function getCellMap(force = false): Promise<CellMap> {
  if (!force && current && Date.now() - current.builtAt < MAP_TTL_MS) return current;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const grids = await batchGetTabs([TABS.events, TABS.lineup], "FORMULA");
      current = buildCellMap(grids[TABS.events], grids[TABS.lineup]);
      return current;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function invalidateCellMap(): void {
  current = null;
}
