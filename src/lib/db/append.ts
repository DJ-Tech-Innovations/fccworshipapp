import type { sheets_v4 } from "googleapis";
import { type EventType, MONTH_NAMES, SLOT_FIELDS, type SlotField } from "../constants";
import { formatHeaderDate, monthBannerLabel, nowManilaIso, parseIsoDate, sundayOrdinal } from "../time";
import { defaultMirrorFormula, retargetFormula } from "./formula";
import { BLOCK, SONG_LINEUP_FIELD_COLUMN, TABS } from "./schema";

/**
 * Pure planning for appending new service blocks. Given a snapshot of the
 * sheet layout, produces ONE list of batchUpdate requests that:
 *   1. grows the grids if needed,
 *   2. adds a gold month banner when the month isn't on "Song Lineup" yet,
 *   3. pastes the format (incl. Key dropdown validation) of an existing block
 *      and fills in the header + slot labels,
 *   4. appends the matching "Events" row and six "Lineup" rows whose formulas
 *      follow the existing pattern and point at the new cells.
 */

export const HEADER_SEPARATOR = "  •  ";

export interface NewEventInput {
  date: string;
  eventType: EventType;
  /** Special: the service name. Sunday: optional occasion, e.g. "Palm Sunday". */
  title?: string;
  /** Song slots for this service (defaults to the type's slots). */
  slots?: string[];
}

export interface NewEventSpec {
  id: string;
  date: string;
  eventType: EventType;
  title: string;
  headerText: string;
  /** Slot names, in order. */
  slots: string[];
  /** One id per slot. */
  slotIds: string[];
}

/** Title (Events.title) and block header text for a new event. */
export function describeEvent(input: NewEventInput): { title: string; headerText: string } {
  const dateText = formatHeaderDate(input.date);
  const extra = input.title?.trim();
  switch (input.eventType) {
    case "Sunday Service": {
      const n = sundayOrdinal(input.date);
      return {
        // Matches the seeded data: an occasion replaces the title ("Palm Sunday").
        title: extra || `Sunday ${n}`,
        headerText: [`SUNDAY ${n}`, dateText, ...(extra ? [extra] : [])].join(HEADER_SEPARATOR),
      };
    }
    case "Sambang Gabi": {
      const night = parseIsoDate(input.date).day - 13;
      return {
        title: `Sambang Gabi Night ${night}`,
        headerText: [`SAMBANG GABI NIGHT ${night}`, dateText].join(HEADER_SEPARATOR),
      };
    }
    case "Special": {
      const name = extra || "Special Service";
      return { title: name, headerText: [name.toUpperCase(), dateText].join(HEADER_SEPARATOR) };
    }
    default: {
      // Admin-added types, e.g. "Youth Service": the optional title, else the type name.
      const name = extra || input.eventType;
      return { title: name, headerText: [name.toUpperCase(), dateText].join(HEADER_SEPARATOR) };
    }
  }
}

export type MonthStyle = "number" | "name";

export interface AppendContext {
  songLineup: {
    sheetId: number;
    rowCount: number;
    /** Last non-empty row (1-based) — may be a footer below the last block. */
    lastUsedRow: number;
    /** Last slot row of the last existing block (1-based). */
    lastBlockEndRow: number;
    existingBanners: string[];
    /** Header row of an existing block to copy formatting from (1-based). */
    templateHeaderRow: number;
    /** Number of slot rows in that template block (its spacer follows them). Default 6. */
    templateSlotCount?: number;
    /** An existing month banner row to copy formatting from, if any. */
    templateBannerRow: number | null;
    /** Rows between a banner and the first block header after it. */
    bannerGap: number;
    /** Pixel heights: [banner, ...gap rows] and the template block's [header, ...slots, spacer]. */
    bannerHeights: (number | null)[];
    blockHeights: (number | null)[];
    /** Frozen columns on "Song Lineup" (merges can't cross them, so they're lifted while adding). */
    frozenColumnCount?: number;
    /** Existing blocks (header row + date), so new services go in date order. */
    blocks?: { headerRow: number; date: string }[];
    /** Existing month banner rows. */
    bannerRows?: { row: number; label: string }[];
  };
  events: {
    sheetId: number;
    rowCount: number;
    lastRow: number;
    headers: string[];
    leaderTemplate: string | null;
    monthStyle: MonthStyle;
  };
  lineup: {
    sheetId: number;
    rowCount: number;
    lastRow: number;
    headers: string[];
    fieldTemplates: Partial<Record<SlotField, string>>;
    monthStyle: MonthStyle;
  };
}

export interface Placement {
  eventId: string;
  headerRow: number;
  slotRows: number[];
  eventsRow: number;
  lineupRows: number[];
}

export interface AppendPlan {
  requests: sheets_v4.Schema$Request[];
  placements: Placement[];
  bannersAdded: string[];
}

type CellData = sheets_v4.Schema$CellData;
const text = (v: string): CellData => ({ userEnteredValue: { stringValue: v } });
const number = (v: number): CellData => ({ userEnteredValue: { numberValue: v } });
const formula = (v: string): CellData => ({ userEnteredValue: { formulaValue: v } });
const blank: CellData = {};
const bool = (v: boolean): CellData => ({ userEnteredValue: { boolValue: v } });

function gridRange(sheetId: number, row1: number, rows: number, colStart = 0, colEnd: number = BLOCK.width) {
  return { sheetId, startRowIndex: row1 - 1, endRowIndex: row1 - 1 + rows, startColumnIndex: colStart, endColumnIndex: colEnd };
}

function monthCell(date: string, style: MonthStyle): CellData {
  const { month } = parseIsoDate(date);
  return style === "number" ? number(month) : text(MONTH_NAMES[month - 1]);
}

function heightRequests(sheetId: number, startRow1: number, heights: (number | null)[]): sheets_v4.Schema$Request[] {
  return heights.flatMap((px, i) =>
    px
      ? [
          {
            updateDimensionProperties: {
              range: { sheetId, dimension: "ROWS", startIndex: startRow1 - 1 + i, endIndex: startRow1 + i },
              properties: { pixelSize: px },
              fields: "pixelSize",
            },
          },
        ]
      : [],
  );
}

function growRequest(sheetId: number, rowCount: number, neededLastRow: number): sheets_v4.Schema$Request[] {
  if (neededLastRow <= rowCount) return [];
  return [{ appendDimension: { sheetId, dimension: "ROWS", length: neededLastRow - rowCount + 20 } }];
}

export function buildAppendPlan(ctx: AppendContext, events: NewEventSpec[], now: string = nowManilaIso()): AppendPlan {
  const sl = ctx.songLineup;
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
  for (const ev of sorted) {
    if (ev.slots.length === 0 || ev.slotIds.length !== ev.slots.length) throw new Error("Each event needs one id per slot");
  }
  if (sorted.length === 0) return { requests: [], placements: [], bannersAdded: [] };

  // Each block: header + its slots + spacer. Formatting comes from the template
  // block's header, first slot row (repeated per slot) and spacer.
  const blockRowsOf = (ev: NewEventSpec) => ev.slots.length + 2;
  const tplSlots = sl.templateSlotCount ?? BLOCK.slotCount;
  const tplHeights = {
    header: sl.blockHeights[0] ?? null,
    slot: sl.blockHeights[1] ?? null,
    spacer: sl.blockHeights[tplSlots + 1] ?? sl.blockHeights.at(-1) ?? null,
  };
  const bannerRows = 1 + sl.bannerGap;
  // After the spacer that follows the last block. Anything below that (the
  // "Salamat po!" footer) is pushed down by inserting rows.
  const end = sl.lastBlockEndRow + 2;
  const blocks = [...(sl.blocks ?? [])].sort((a, b) => a.headerRow - b.headerRow);
  const bannerAt = new Map((sl.bannerRows ?? []).map((b) => [b.row, b.label]));

  /**
   * Where a new service's rows go (a row of the sheet as it is now): just
   * before the first existing block with a later date — but if that block is
   * the first of a different month, before that month's banner.
   */
  const anchorFor = (date: string): number => {
    const next = blocks.find((b) => b.date > date);
    if (!next) return end;
    for (let r = next.headerRow - 1; r >= next.headerRow - 1 - sl.bannerGap; r--) {
      const label = bannerAt.get(r);
      if (label) return label === monthBannerLabel(date) ? next.headerRow : r;
    }
    return next.headerRow;
  };

  // Month banners are decided in date order across everything being added.
  const banners = new Set(sl.existingBanners);
  const bannersAdded: string[] = [];
  const items = sorted.map((ev) => {
    const label = monthBannerLabel(ev.date);
    const banner = !banners.has(label) && sl.templateBannerRow !== null;
    if (banner) {
      banners.add(label);
      bannersAdded.push(label);
    }
    return { ev, label, banner, anchor: anchorFor(ev.date) };
  });
  const groups = new Map<number, typeof items>();
  for (const it of items) groups.set(it.anchor, [...(groups.get(it.anchor) ?? []), it]);

  // Insert bottom-up so earlier insertions never move the rows still to come.
  const inserted: { anchor: number; size: number }[] = [];
  const shifted = (row: number) => row + inserted.filter((c) => c.anchor <= row).reduce((n, c) => n + c.size, 0);
  const growReqs: sheets_v4.Schema$Request[] = [];
  const slReqs: sheets_v4.Schema$Request[] = [];
  const headerAtInsert = new Map<string, { row: number; anchor: number }>();

  for (const anchor of [...groups.keys()].sort((a, b) => b - a)) {
    const group = groups.get(anchor)!;
    const size = group.reduce((n, it) => n + (it.banner ? bannerRows : 0) + blockRowsOf(it.ev), 0);
    const insertRows: sheets_v4.Schema$Request = {
      insertDimension: {
        range: { sheetId: sl.sheetId, dimension: "ROWS", startIndex: anchor - 1, endIndex: anchor - 1 + size },
        inheritFromBefore: false,
      },
    };
    if (anchor !== end || sl.lastUsedRow >= end) slReqs.push(insertRows);
    else growReqs.push(...growRequest(sl.sheetId, sl.rowCount, end + size - 1));
    inserted.push({ anchor, size });

    let cursor = anchor;
    for (const it of group) {
      if (it.banner && sl.templateBannerRow) {
        slReqs.push(
          {
            copyPaste: {
              source: gridRange(sl.sheetId, shifted(sl.templateBannerRow), bannerRows),
              destination: gridRange(sl.sheetId, cursor, bannerRows),
              pasteType: "PASTE_FORMAT",
            },
          },
          { unmergeCells: { range: gridRange(sl.sheetId, cursor, 1) } },
          { mergeCells: { range: gridRange(sl.sheetId, cursor, 1), mergeType: "MERGE_ALL" } },
          ...heightRequests(sl.sheetId, cursor, sl.bannerHeights),
          {
            updateCells: {
              start: { sheetId: sl.sheetId, rowIndex: cursor - 1, columnIndex: 0 },
              rows: [{ values: [text(it.label)] }],
              fields: "userEnteredValue",
            },
          },
        );
        cursor += bannerRows;
      }
      const n = it.ev.slots.length;
      const tpl = shifted(sl.templateHeaderRow);
      const paste = (sourceRow: number, destRow: number): sheets_v4.Schema$Request => ({
        copyPaste: {
          source: gridRange(sl.sheetId, sourceRow, 1),
          destination: gridRange(sl.sheetId, destRow, 1),
          pasteType: "PASTE_FORMAT",
        },
      });
      slReqs.push(
        paste(tpl, cursor),
        ...Array.from({ length: n }, (_, i) => paste(tpl + 1, cursor + 1 + i)),
        paste(tpl + tplSlots + 1, cursor + n + 1),
        { unmergeCells: { range: gridRange(sl.sheetId, cursor, 1) } },
        {
          mergeCells: {
            range: gridRange(sl.sheetId, cursor, 1, BLOCK.titleMerge.start, BLOCK.titleMerge.end),
            mergeType: "MERGE_ALL",
          },
        },
        {
          mergeCells: {
            range: gridRange(sl.sheetId, cursor, 1, BLOCK.leaderInputMerge.start, BLOCK.leaderInputMerge.end),
            mergeType: "MERGE_ALL",
          },
        },
        ...heightRequests(sl.sheetId, cursor, [tplHeights.header, ...Array.from({ length: n }, () => tplHeights.slot), tplHeights.spacer]),
        {
          updateCells: {
            start: { sheetId: sl.sheetId, rowIndex: cursor - 1, columnIndex: 0 },
            rows: [
              { values: [text(it.ev.headerText), blank, blank, blank, text(BLOCK.leaderLabel)] },
              ...it.ev.slots.map((name) => ({ values: [text(name)] })),
            ],
            fields: "userEnteredValue",
          },
        },
      );
      headerAtInsert.set(it.ev.id, { row: cursor, anchor });
      cursor += blockRowsOf(it.ev);
    }
  }

  // Final row of each new block, after the insertions made above it.
  const finalHeaderRow = (id: string) => {
    const at = headerAtInsert.get(id)!;
    return at.row + inserted.filter((c) => c.anchor < at.anchor).reduce((n, c) => n + c.size, 0);
  };

  const placements: Placement[] = [];
  const eventsRowsData: sheets_v4.Schema$RowData[] = [];
  const lineupRowsData: sheets_v4.Schema$RowData[] = [];
  let eventsRow = ctx.events.lastRow + 1;
  let lineupRow = ctx.lineup.lastRow + 1;

  for (const { ev } of items) {
    const headerRow = finalHeaderRow(ev.id);
    const slotRows = ev.slots.map((_, i) => headerRow + 1 + i);
    const { year } = parseIsoDate(ev.date);
    const leaderTarget = { col: BLOCK.leaderInputMerge.start, row: headerRow };
    const leaderFormula = ctx.events.leaderTemplate
      ? retargetFormula(ctx.events.leaderTemplate, TABS.songLineup, leaderTarget)
      : defaultMirrorFormula(TABS.songLineup, leaderTarget);
    const eventRecord: Record<string, CellData> = {
      id: text(ev.id),
      date: text(ev.date),
      year: number(year),
      month: monthCell(ev.date, ctx.events.monthStyle),
      event_type: text(ev.eventType),
      title: text(ev.title),
      worship_leader: formula(leaderFormula),
      status: text("draft"),
      updated_at: text(now),
    };
    eventsRowsData.push({ values: ctx.events.headers.map((h) => eventRecord[h] ?? blank) });

    const lineupRows: number[] = [];
    ev.slots.forEach((slot, i) => {
      const record: Record<string, CellData> = {
        id: text(ev.slotIds[i]),
        event_id: text(ev.id),
        date: text(ev.date),
        year: number(year),
        month: monthCell(ev.date, ctx.lineup.monthStyle),
        event_type: text(ev.eventType),
        event_title: text(ev.title),
        slot_order: number(i + 1),
        slot: text(slot),
        slides_ready: bool(false),
        updated_at: text(now),
      };
      for (const field of SLOT_FIELDS) {
        const target = { col: SONG_LINEUP_FIELD_COLUMN[field], row: slotRows[i] };
        const template = ctx.lineup.fieldTemplates[field];
        record[field] = formula(
          template ? retargetFormula(template, TABS.songLineup, target) : defaultMirrorFormula(TABS.songLineup, target),
        );
      }
      lineupRowsData.push({ values: ctx.lineup.headers.map((h) => record[h] ?? blank) });
      lineupRows.push(lineupRow + i);
    });

    placements.push({ eventId: ev.id, headerRow, slotRows, eventsRow, lineupRows });
    eventsRow += 1;
    lineupRow += ev.slots.length;
  }

  // Block headers merge A:D, which can't cross a frozen column: unfreeze while
  // adding, then freeze again exactly as it was.
  const frozenCols = sl.frozenColumnCount ?? 0;
  const freeze = (count: number): sheets_v4.Schema$Request => ({
    updateSheetProperties: {
      properties: { sheetId: sl.sheetId, gridProperties: { frozenColumnCount: count } },
      fields: "gridProperties.frozenColumnCount",
    },
  });

  const requests: sheets_v4.Schema$Request[] = [
    ...(frozenCols > 0 ? [freeze(0)] : []),
    ...growReqs,
    ...growRequest(ctx.events.sheetId, ctx.events.rowCount, eventsRow - 1),
    ...growRequest(ctx.lineup.sheetId, ctx.lineup.rowCount, lineupRow - 1),
    ...slReqs,
    {
      updateCells: {
        start: { sheetId: ctx.events.sheetId, rowIndex: ctx.events.lastRow, columnIndex: 0 },
        rows: eventsRowsData,
        fields: "userEnteredValue",
      },
    },
    {
      updateCells: {
        start: { sheetId: ctx.lineup.sheetId, rowIndex: ctx.lineup.lastRow, columnIndex: 0 },
        rows: lineupRowsData,
        fields: "userEnteredValue",
      },
    },
    ...(frozenCols > 0 ? [freeze(frozenCols)] : []),
  ];
  return { requests, placements, bannersAdded };
}
