import { randomUUID } from "node:crypto";
import { BLOCK, MONTH_BANNER_RE, TABS } from "./schema";
import { quoteSheet } from "./a1";
import { sheetsTransport } from "./client";
import { getCellMap, invalidateCellMap } from "./cellmap";
import { invalidate, TAGS } from "./cache";
import { type AppendContext, buildAppendPlan, describeEvent, type MonthStyle, type NewEventInput, type NewEventSpec } from "./append";
import { parseEvents, parseLineup } from "./parse";
import { batchGetTabs, batchUpdate, forgetSheetProps, getSheetProps, readTables } from "./sheets";
import { type Cell, normalizeText, toTable } from "./table";
import { StructureError, type LineupEvent, type SlotPatch } from "./types";
import { saveSlots } from "./lineup-writes";
import { SLOT_FIELDS, SLOT_NAMES } from "../constants";

function detectMonthStyle(grid: Cell[][]): MonthStyle {
  const t = toTable("", grid);
  const col = t.idx.month;
  if (col === undefined) return "number";
  for (let i = t.rows.length - 1; i >= 0; i--) {
    const v = t.rows[i].cells[col];
    if (v === "" || v === null || v === undefined) continue;
    return typeof v === "number" || /^\d+$/.test(String(v).trim()) ? "number" : "name";
  }
  return "number";
}

/** Reads everything needed to plan an append (4 API calls, all reads). */
async function loadAppendContext(): Promise<{ ctx: AppendContext; existing: LineupEvent[] }> {
  const [props, map, sl, unformatted] = await Promise.all([
    getSheetProps(true),
    getCellMap(true),
    batchGetTabs([TABS.songLineup], "FORMATTED_VALUE"),
    batchGetTabs([TABS.events, TABS.lineup], "UNFORMATTED_VALUE"),
  ]);
  const slProps = props[TABS.songLineup];
  const evProps = props[TABS.events];
  const lnProps = props[TABS.lineup];
  if (!slProps || !evProps || !lnProps) throw new StructureError("Song Lineup, Events and Lineup tabs are required.");

  const grid = sl[TABS.songLineup];
  const colA = (row1: number) => normalizeText(grid[row1 - 1]?.[0]);
  const colE = (row1: number) => normalizeText(grid[row1 - 1]?.[BLOCK.leaderLabelCol]);
  const lastUsedRow = grid.length;

  const banners: { row: number; label: string }[] = [];
  const headerRows: number[] = [];
  for (let r = 1; r <= lastUsedRow; r++) {
    const a = colA(r).toUpperCase().replace(/\s+/g, " ");
    if (MONTH_BANNER_RE.test(a)) banners.push({ row: r, label: a });
    else if (colE(r).toLowerCase() === BLOCK.leaderLabel.toLowerCase() && r > 8) headerRows.push(r);
  }
  const templateHeaderRow = headerRows.at(-1);
  if (!templateHeaderRow) throw new StructureError('No existing service block found on "Song Lineup" to copy.');
  // How many slot rows the template block has (blocks are no longer always 6).
  const templateEvent = Object.values(map.events).find((e) => e.headerRow === templateHeaderRow);
  const templateSlotCount =
    templateEvent && Object.keys(templateEvent.slots).length ? Object.keys(templateEvent.slots).length : BLOCK.slotCount;
  const templateBanner = banners.at(-1) ?? null;
  const nextHeader = templateBanner ? headerRows.find((h) => h > templateBanner.row) : undefined;
  const bannerGap = templateBanner && nextHeader ? Math.min(2, Math.max(0, nextHeader - templateBanner.row - 1)) : 0;

  // Row heights so new blocks look identical (copyPaste doesn't carry them).
  const heightRanges = [
    `${quoteSheet(TABS.songLineup)}!A${templateHeaderRow}:A${templateHeaderRow + templateSlotCount + 1}`,
    ...(templateBanner ? [`${quoteSheet(TABS.songLineup)}!A${templateBanner.row}:A${templateBanner.row + bannerGap}`] : []),
  ];
  const meta = await (
    await sheetsTransport()
  ).get({
    ranges: heightRanges,
    fields: "sheets.data(startRow,rowMetadata.pixelSize)",
  });
  const data = meta.sheets?.[0]?.data ?? [];
  const heights = (i: number, n: number) => Array.from({ length: n }, (_, k) => data[i]?.rowMetadata?.[k]?.pixelSize ?? null);

  const ctx: AppendContext = {
    songLineup: {
      sheetId: slProps.sheetId,
      rowCount: slProps.rowCount,
      frozenColumnCount: slProps.frozenColumnCount,
      lastUsedRow,
      lastBlockEndRow: templateHeaderRow + templateSlotCount,
      templateSlotCount,
      existingBanners: banners.map((b) => b.label),
      templateHeaderRow,
      templateBannerRow: templateBanner?.row ?? null,
      bannerGap,
      blockHeights: heights(0, templateSlotCount + 2),
      bannerHeights: templateBanner ? heights(1, bannerGap + 1) : [],
      blocks: Object.values(map.events)
        .filter((e) => e.headerRow > 0)
        .map((e) => ({ headerRow: e.headerRow, date: e.date })),
      bannerRows: banners,
    },
    events: {
      sheetId: evProps.sheetId,
      rowCount: evProps.rowCount,
      lastRow: map.lastRow.events,
      headers: Object.entries(map.eventsCols)
        .sort((a, b) => a[1] - b[1])
        .map(([h]) => h),
      leaderTemplate: map.templates.leader,
      monthStyle: detectMonthStyle(unformatted[TABS.events]),
    },
    lineup: {
      sheetId: lnProps.sheetId,
      rowCount: lnProps.rowCount,
      lastRow: map.lastRow.lineup,
      headers: Object.entries(map.lineupCols)
        .sort((a, b) => a[1] - b[1])
        .map(([h]) => h),
      fieldTemplates: map.templates.fields,
      monthStyle: detectMonthStyle(unformatted[TABS.lineup]),
    },
  };
  return { ctx, existing: parseEvents(toTable(TABS.events, unformatted[TABS.events])) };
}

export interface CreateEventsResult {
  created: { id: string; date: string; eventType: string; title: string }[];
  skipped: { date: string; eventType: string; reason: string }[];
}

/**
 * Appends new services: month banners + formatted blocks on "Song Lineup",
 * plus "Events"/"Lineup" rows wired to the new cells — in ONE batchUpdate.
 */
export async function createEvents(inputs: NewEventInput[]): Promise<CreateEventsResult> {
  const { ctx, existing } = await loadAppendContext();
  const taken = new Set(existing.map((e) => `${e.date}|${e.eventType}`));
  const skipped: CreateEventsResult["skipped"] = [];
  const specs: NewEventSpec[] = [];
  for (const input of inputs) {
    const key = `${input.date}|${input.eventType}`;
    if (taken.has(key) && input.eventType !== "Special") {
      skipped.push({ date: input.date, eventType: input.eventType, reason: "Already exists" });
      continue;
    }
    taken.add(key);
    const { title, headerText } = describeEvent(input);
    const slots = input.slots?.length ? input.slots.map((x) => x.trim()).filter(Boolean) : [...SLOT_NAMES];
    specs.push({
      id: randomUUID(),
      date: input.date,
      eventType: input.eventType,
      title,
      headerText,
      slots,
      slotIds: slots.map(() => randomUUID()),
    });
  }
  if (specs.length === 0) return { created: [], skipped };

  const plan = buildAppendPlan(ctx, specs);
  try {
    await batchUpdate(plan.requests);
  } finally {
    invalidateCellMap();
    forgetSheetProps();
    invalidate(TAGS.lineup);
  }
  return {
    created: specs.map((s) => ({ id: s.id, date: s.date, eventType: s.eventType, title: s.title })),
    skipped,
  };
}

/** Copies the song details of one event's six slots into another event. */
export async function duplicateLineup(sourceEventId: string, targetEventId: string, submittedBy: string) {
  const tables = await readTables([TABS.lineup]);
  const slots = parseLineup(tables[TABS.lineup]);
  const source = slots.filter((s) => s.eventId === sourceEventId);
  const target = slots.filter((s) => s.eventId === targetEventId);
  if (source.length === 0) throw new StructureError("The source service has no slots.");
  const patches: SlotPatch[] = [];
  for (const t of target) {
    const s = source.find((x) => x.slotOrder === t.slotOrder);
    if (!s) continue;
    const expected = Object.fromEntries(SLOT_FIELDS.map((f) => [f, t[f]])) as SlotPatch["expected"];
    patches.push({
      slotOrder: t.slotOrder,
      expected,
      values: {
        song_title: s.song_title,
        artist_version: s.artist_version,
        key: s.key,
        song_leader: s.song_leader,
        link: s.link,
        notes: s.notes,
      },
    });
  }
  return saveSlots(targetEventId, patches, submittedBy);
}
