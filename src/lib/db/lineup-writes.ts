import { MONTH_NAMES, SLOT_FIELDS, SLOT_NAMES, type EventStatus, type SlotField } from "../constants";
import { isIsoDate, nowManilaIso, parseIsoDate } from "../time";
import { type CellRef, cellToA1, indexToCol, quoteSheet, rangeA1 } from "./a1";
import { invalidate, TAGS } from "./cache";
import { type CellMap, type EventCells, getCellMap } from "./cellmap";
import { BLOCK, TABS } from "./schema";
import { parseLineup } from "./parse";
import { batchGetRanges, batchWriteValues, readTables, type ValueWrite } from "./sheets";
import { normalizeText } from "./table";
import { ConflictError, NotFoundError, type SlotPatch, type SlotValues, StructureError } from "./types";

/**
 * Writers for lineup data. Song details and the worship leader are written to
 * the yellow input cells on "Song Lineup" (located via the formula cell map),
 * never over the formulas in "Events"/"Lineup". Only plain-value columns
 * (status, slides_ready, updated_at) are written in place on those tabs.
 */

const same = (a: unknown, b: unknown) => normalizeText(a) === normalizeText(b);
const canon = (v: unknown) => normalizeText(v).toLowerCase().replace(/\s+/g, " ");

function plainCell(tab: string, cols: Record<string, number>, column: string, row: number): string {
  const col = cols[column];
  if (col === undefined) throw new StructureError(`Tab "${tab}" is missing column "${column}"`);
  return `${quoteSheet(tab)}!${indexToCol(col)}${row}`;
}

/** "December 16, 2026" — how block headers spell the date. */
function headerDateFragment(date: string): string | null {
  if (!isIsoDate(date)) return null;
  const { year, month, day } = parseIsoDate(date);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`.toLowerCase();
}

async function eventCells(map: CellMap, eventId: string): Promise<EventCells | null> {
  return map.events[eventId] ?? null;
}

/**
 * Runs `fn` with the cached cell map; if it reports a structure mismatch the
 * map is rebuilt from the formulas and `fn` runs once more with `fresh=true`.
 */
async function withCellMap<T>(fn: (map: CellMap, fresh: boolean) => Promise<T>): Promise<T> {
  const cached = await getCellMap();
  try {
    return await fn(cached, false);
  } catch (err) {
    if (!(err instanceof StructureError || err instanceof NotFoundError)) throw err;
    const rebuilt = await getCellMap(true);
    return fn(rebuilt, true);
  }
}

interface SlotRead {
  label: string;
  values: SlotValues;
}

function slotRanges(refs: Record<SlotField, CellRef>): string[] {
  const label = rangeA1(TABS.songLineup, { col: 0, row: refs.song_title.row });
  return [label, ...SLOT_FIELDS.map((f) => rangeA1(TABS.songLineup, refs[f]))];
}

function readSlot(grids: unknown[][][], offset: number): SlotRead {
  const at = (i: number) => normalizeText(grids[offset + i]?.[0]?.[0]);
  const values = {} as SlotValues;
  SLOT_FIELDS.forEach((f, i) => {
    values[f] = at(i + 1);
  });
  return { label: at(0), values };
}

export interface SaveSlotsResult {
  changedSlots: number[];
  status: EventStatus | null;
}

/**
 * Saves edits for one or more of an event's six slots in a single batch.
 * Re-reads the target cells first and rejects the save if anything differs
 * from what the editor loaded.
 */
export async function saveSlots(eventId: string, patches: SlotPatch[], submittedBy: string): Promise<SaveSlotsResult> {
  const result = await withCellMap(async (map, fresh) => {
    const ev = await eventCells(map, eventId);
    if (!ev) throw new NotFoundError("That service no longer exists in the sheet.");
    const targets = patches.map((p) => {
      const cells = ev.slots[p.slotOrder];
      if (!cells) throw new NotFoundError(`Slot ${p.slotOrder} isn't linked to the sheet.`);
      return { patch: p, cells };
    });

    // One batchGet: header title + each slot's label and current values + event status.
    const headerRange = rangeA1(TABS.songLineup, { col: 0, row: ev.headerRow });
    const statusRange = plainCell(TABS.events, map.eventsCols, "status", ev.eventsRow);
    const idRange = plainCell(TABS.events, map.eventsCols, "id", ev.eventsRow);
    const ranges = [headerRange, statusRange, idRange, ...targets.flatMap((t) => slotRanges(t.cells.refs))];
    const grids = await batchGetRanges(ranges);

    if (!same(grids[2]?.[0]?.[0], eventId)) throw new StructureError("Events row moved.");
    const dateFragment = headerDateFragment(ev.date);
    const headerText = canon(grids[0]?.[0]?.[0]);
    if (!fresh && dateFragment && headerText && !headerText.includes(dateFragment)) {
      throw new StructureError("Block header doesn't match the event date.");
    }

    const now = nowManilaIso();
    const writes: ValueWrite[] = [];
    const changedSlots: number[] = [];
    targets.forEach(({ patch, cells }, i) => {
      const current = readSlot(grids, 3 + i * (SLOT_FIELDS.length + 1));
      // The row must be this slot's row. The name may differ between tabs (e.g. the
      // Lineup tab renamed to "Lord Supper Song" while Song Lineup still says
      // "Last Supper Song"), so accept either that name or the standard name for
      // this slot position.
      const standard = SLOT_NAMES[patch.slotOrder - 1];
      if (canon(current.label) !== canon(cells.slot) && (!standard || canon(current.label) !== canon(standard))) {
        throw new StructureError(`Row ${cells.refs.song_title.row} on "Song Lineup" is not "${cells.slot}".`);
      }
      for (const f of SLOT_FIELDS) {
        if (!same(current.values[f], patch.expected[f])) throw new ConflictError();
      }
      const next: SlotValues = {
        ...patch.values,
        submitted_by: normalizeText(patch.values.song_title) ? submittedBy : "",
      };
      const contentChanged = SLOT_FIELDS.some((f) => f !== "submitted_by" && !same(next[f], current.values[f]));
      if (!contentChanged) return;
      for (const f of SLOT_FIELDS) {
        if (!same(next[f], current.values[f])) {
          writes.push({ range: rangeA1(TABS.songLineup, cells.refs[f]), values: [[normalizeText(next[f])]] });
        }
      }
      writes.push({ range: plainCell(TABS.lineup, map.lineupCols, "updated_at", cells.lineupRow), values: [[now]] });
      changedSlots.push(patch.slotOrder);
    });

    if (writes.length > 0) {
      writes.push({ range: plainCell(TABS.events, map.eventsCols, "updated_at", ev.eventsRow), values: [[now]] });
      await batchWriteValues(writes);
    }
    const status = normalizeText(grids[1]?.[0]?.[0]).toLowerCase() === "published" ? "published" : "draft";
    return { changedSlots, status } satisfies SaveSlotsResult;
  });
  if (result.changedSlots.length) invalidate(TAGS.lineup);
  return result;
}

/**
 * Renames a song in every lineup that uses it (past and upcoming), by writing
 * the new title into each slot's "Song Lineup" title cell. A cell that no
 * longer holds the old title (someone just changed it) is left alone.
 * Returns how many slots were renamed.
 */
export async function renameSongInLineups(from: string, to: string): Promise<number> {
  const key = canon(from);
  const title = normalizeText(to);
  if (!key || !title || (key === canon(title) && normalizeText(from) === title)) return 0;
  const slots = parseLineup((await readTables([TABS.lineup]))[TABS.lineup]).filter((s) => canon(s.song_title) === key);
  if (slots.length === 0) return 0;

  const renamed = await withCellMap(async (map) => {
    const cells = slots
      .map((s) => {
        const at = map.slotIndex[s.id];
        return at ? map.events[at.eventId]?.slots[at.slotOrder] : undefined;
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (cells.length === 0) return 0;
    const grids = await batchGetRanges(cells.map((c) => rangeA1(TABS.songLineup, c.refs.song_title)));
    const now = nowManilaIso();
    const writes: ValueWrite[] = [];
    let count = 0;
    cells.forEach((c, i) => {
      if (canon(grids[i]?.[0]?.[0]) !== key) return;
      writes.push({ range: rangeA1(TABS.songLineup, c.refs.song_title), values: [[title]] });
      writes.push({ range: plainCell(TABS.lineup, map.lineupCols, "updated_at", c.lineupRow), values: [[now]] });
      count++;
    });
    if (writes.length) await batchWriteValues(writes);
    return count;
  });
  if (renamed) invalidate(TAGS.lineup);
  return renamed;
}

/** Sets the worship leader name in the merged F:H input of the block header. */
export async function setWorshipLeader(eventId: string, name: string, expected: string): Promise<{ status: EventStatus }> {
  const result = await withCellMap(async (map) => {
    const ev = await eventCells(map, eventId);
    if (!ev?.leaderRef) throw new NotFoundError("That service's worship leader cell isn't linked.");
    const labelRange = rangeA1(TABS.songLineup, { col: BLOCK.leaderLabelCol, row: ev.leaderRef.row });
    const grids = await batchGetRanges([
      labelRange,
      rangeA1(TABS.songLineup, ev.leaderRef),
      plainCell(TABS.events, map.eventsCols, "id", ev.eventsRow),
      plainCell(TABS.events, map.eventsCols, "status", ev.eventsRow),
    ]);
    if (canon(grids[0]?.[0]?.[0]) !== canon(BLOCK.leaderLabel)) {
      throw new StructureError(`"${BLOCK.leaderLabel}" not found at ${cellToA1({ col: BLOCK.leaderLabelCol, row: ev.leaderRef.row })}.`);
    }
    if (!same(grids[2]?.[0]?.[0], eventId)) throw new StructureError("Events row moved.");
    if (!same(grids[1]?.[0]?.[0], expected)) throw new ConflictError();
    if (!same(grids[1]?.[0]?.[0], name)) {
      await batchWriteValues([
        { range: rangeA1(TABS.songLineup, ev.leaderRef), values: [[normalizeText(name)]] },
        { range: plainCell(TABS.events, map.eventsCols, "updated_at", ev.eventsRow), values: [[nowManilaIso()]] },
      ]);
    }
    const status: EventStatus = normalizeText(grids[3]?.[0]?.[0]).toLowerCase() === "published" ? "published" : "draft";
    return { status };
  });
  invalidate(TAGS.lineup);
  return result;
}

/** Sets Events.status (plain value) in place. */
export async function setEventStatus(eventId: string, status: EventStatus): Promise<{ previous: EventStatus }> {
  const result = await withCellMap(async (map) => {
    const ev = await eventCells(map, eventId);
    if (!ev) throw new NotFoundError("That service no longer exists in the sheet.");
    const statusRange = plainCell(TABS.events, map.eventsCols, "status", ev.eventsRow);
    const grids = await batchGetRanges([plainCell(TABS.events, map.eventsCols, "id", ev.eventsRow), statusRange]);
    if (!same(grids[0]?.[0]?.[0], eventId)) throw new StructureError("Events row moved.");
    const previous: EventStatus = normalizeText(grids[1]?.[0]?.[0]).toLowerCase() === "published" ? "published" : "draft";
    await batchWriteValues([
      { range: statusRange, values: [[status]] },
      { range: plainCell(TABS.events, map.eventsCols, "updated_at", ev.eventsRow), values: [[nowManilaIso()]] },
    ]);
    return { previous };
  });
  invalidate(TAGS.lineup);
  return result;
}

/** Toggles Lineup.slides_ready (plain value) in place. */
export async function setSlidesReady(slotId: string, ready: boolean): Promise<void> {
  await withCellMap(async (map) => {
    const loc = map.slotIndex[slotId];
    const cells = loc ? map.events[loc.eventId]?.slots[loc.slotOrder] : undefined;
    if (!cells) throw new NotFoundError("That song slot no longer exists in the sheet.");
    const idRange = plainCell(TABS.lineup, map.lineupCols, "id", cells.lineupRow);
    const [idGrid] = await batchGetRanges([idRange]);
    if (!same(idGrid?.[0]?.[0], slotId)) throw new StructureError("Lineup row moved.");
    await batchWriteValues([
      { range: plainCell(TABS.lineup, map.lineupCols, "slides_ready", cells.lineupRow), values: [[ready]] },
      { range: plainCell(TABS.lineup, map.lineupCols, "updated_at", cells.lineupRow), values: [[nowManilaIso()]] },
    ]);
  });
  invalidate(TAGS.lineup);
}
