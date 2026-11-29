import { describe, expect, it } from "vitest";
import type { sheets_v4 } from "googleapis";
import { type AppendContext, buildAppendPlan, describeEvent, type NewEventSpec } from "@/lib/db/append";
import { parseFormulaTarget } from "@/lib/db/formula";
import { HEADERS } from "@/lib/db/schema";
import { SLOT_NAMES } from "@/lib/constants";

const SL = 0;
const EV = 11;
const LN = 22;

function ctx(overrides: Partial<AppendContext["songLineup"]> = {}): AppendContext {
  return {
    songLineup: {
      sheetId: SL,
      rowCount: 600,
      lastUsedRow: 520,
      lastBlockEndRow: 520,
      existingBanners: ["DECEMBER 2026", "JANUARY 2027"],
      templateHeaderRow: 514,
      templateBannerRow: 9,
      bannerGap: 0,
      bannerHeights: [36],
      blockHeights: [32, 28, 28, 28, 28, 28, 28, 12],
      ...overrides,
    },
    events: {
      sheetId: EV,
      rowCount: 63,
      lastRow: 63,
      headers: [...HEADERS.events],
      leaderTemplate: `=IF('Song Lineup'!F10="","",'Song Lineup'!F10)`,
      monthStyle: "number",
    },
    lineup: {
      sheetId: LN,
      rowCount: 1000,
      lastRow: 373,
      headers: [...HEADERS.lineup],
      fieldTemplates: { song_title: `=IF('Song Lineup'!B11="","",'Song Lineup'!B11)` },
      monthStyle: "number",
    },
  };
}

function spec(id: string, date: string, eventType: NewEventSpec["eventType"] = "Sunday Service", title?: string): NewEventSpec {
  const d = describeEvent({ date, eventType, title });
  return {
    id,
    date,
    eventType,
    title: d.title,
    headerText: d.headerText,
    slots: [...SLOT_NAMES],
    slotIds: SLOT_NAMES.map((_, i) => `${id}-${i}`),
  };
}

const kinds = (reqs: sheets_v4.Schema$Request[]) => reqs.map((r) => Object.keys(r)[0]);
const cellsFor = (reqs: sheets_v4.Schema$Request[], sheetId: number) =>
  reqs.filter((r) => r.updateCells?.start?.sheetId === sheetId).map((r) => r.updateCells!);

describe("describeEvent", () => {
  it("formats Sunday headers with the Sunday ordinal and optional occasion", () => {
    expect(describeEvent({ date: "2027-03-21", eventType: "Sunday Service", title: "Palm Sunday" })).toEqual({
      title: "Palm Sunday",
      headerText: "SUNDAY 12  •  Sun, March 21, 2027  •  Palm Sunday",
    });
    expect(describeEvent({ date: "2027-01-03", eventType: "Sunday Service" }).headerText).toBe("SUNDAY 1  •  Sun, January 3, 2027");
  });

  it("numbers Sambang Gabi nights from Dec 14", () => {
    expect(describeEvent({ date: "2026-12-16", eventType: "Sambang Gabi" })).toEqual({
      title: "Sambang Gabi Night 3",
      headerText: "SAMBANG GABI NIGHT 3  •  Wed, December 16, 2026",
    });
  });

  it("uses the given name for special services", () => {
    expect(describeEvent({ date: "2027-04-02", eventType: "Special", title: "Good Friday Service" }).headerText).toBe(
      "GOOD FRIDAY SERVICE  •  Fri, April 2, 2027",
    );
  });
});

describe("buildAppendPlan", () => {
  it("appends a block in an existing month without a banner", () => {
    const plan = buildAppendPlan(ctx(), [spec("e1", "2027-01-10")], "NOW");
    expect(plan.bannersAdded).toEqual([]);
    // lastUsedRow 520 + spacer 521 → header at 522, slots 523–528
    expect(plan.placements[0]).toMatchObject({ headerRow: 522, slotRows: [523, 524, 525, 526, 527, 528], eventsRow: 64 });
    expect(plan.placements[0].lineupRows).toEqual([374, 375, 376, 377, 378, 379]);

    // Header, each slot (from the template's first slot row), then the spacer — one row each.
    const pastes = plan.requests.filter((r) => r.copyPaste).map((r) => r.copyPaste!);
    expect(pastes.every((p) => p.pasteType === "PASTE_FORMAT")).toBe(true);
    expect(pastes.map((p) => [p.source!.startRowIndex! + 1, p.destination!.startRowIndex! + 1])).toEqual([
      [514, 522],
      [515, 523],
      [515, 524],
      [515, 525],
      [515, 526],
      [515, 527],
      [515, 528],
      [521, 529],
    ]);
    expect(pastes[0].source).toEqual({ sheetId: SL, startRowIndex: 513, endRowIndex: 514, startColumnIndex: 0, endColumnIndex: 8 });

    const merges = plan.requests.filter((r) => r.mergeCells).map((r) => r.mergeCells!.range);
    expect(merges).toEqual([
      { sheetId: SL, startRowIndex: 521, endRowIndex: 522, startColumnIndex: 0, endColumnIndex: 4 },
      { sheetId: SL, startRowIndex: 521, endRowIndex: 522, startColumnIndex: 5, endColumnIndex: 8 },
    ]);
  });

  it("writes header text, the leader label and the six slot names", () => {
    const plan = buildAppendPlan(
      ctx({ existingBanners: ["MARCH 2027"] }),
      [spec("e1", "2027-03-21", "Sunday Service", "Palm Sunday")],
      "NOW",
    );
    const [block] = cellsFor(plan.requests, SL);
    expect(block.start).toEqual({ sheetId: SL, rowIndex: 521, columnIndex: 0 });
    expect(block.fields).toBe("userEnteredValue");
    const rows = block.rows!;
    expect(rows[0].values![0].userEnteredValue?.stringValue).toBe("SUNDAY 12  •  Sun, March 21, 2027  •  Palm Sunday");
    expect(rows[0].values![4].userEnteredValue?.stringValue).toBe("Worship Leader:");
    expect(rows.slice(1).map((r) => r.values![0].userEnteredValue?.stringValue)).toEqual([...SLOT_NAMES]);
  });

  it("adds a gold month banner when the month is new, then the block below it", () => {
    const plan = buildAppendPlan(ctx(), [spec("e1", "2027-02-07")], "NOW");
    expect(plan.bannersAdded).toEqual(["FEBRUARY 2027"]);
    expect(plan.placements[0].headerRow).toBe(523);
    const bannerMerge = plan.requests.find(
      (r) => r.mergeCells && r.mergeCells.range?.endColumnIndex === 8 && r.mergeCells.range.startColumnIndex === 0,
    );
    expect(bannerMerge?.mergeCells?.range).toMatchObject({ startRowIndex: 521, endRowIndex: 522 });
    const [banner] = cellsFor(plan.requests, SL);
    expect(banner.rows![0].values![0].userEnteredValue?.stringValue).toBe("FEBRUARY 2027");
  });

  it("adds one banner per new month across a bulk append, sorted by date", () => {
    const plan = buildAppendPlan(
      ctx(),
      [spec("b", "2027-03-07"), spec("a", "2027-02-28"), spec("c", "2027-03-14"), spec("d", "2027-02-21")],
      "NOW",
    );
    expect(plan.bannersAdded).toEqual(["FEBRUARY 2027", "MARCH 2027"]);
    expect(plan.placements.map((p) => p.eventId)).toEqual(["d", "a", "b", "c"]);
    // Feb banner 522, d 523–530, a 531–538, Mar banner 539, b 540, c 548
    expect(plan.placements.map((p) => p.headerRow)).toEqual([523, 531, 540, 548]);
    expect(plan.placements.map((p) => p.eventsRow)).toEqual([64, 65, 66, 67]);
  });

  it("respects the gap between a banner and its first block", () => {
    const plan = buildAppendPlan(ctx({ bannerGap: 1, bannerHeights: [36, 10] }), [spec("e1", "2027-02-07")], "NOW");
    expect(plan.placements[0].headerRow).toBe(524);
  });

  it("wires Events and Lineup rows with formulas that point at the new cells", () => {
    const plan = buildAppendPlan(ctx(), [spec("e1", "2027-01-10")], "NOW");
    const [eventsRows] = cellsFor(plan.requests, EV);
    expect(eventsRows.start).toEqual({ sheetId: EV, rowIndex: 63, columnIndex: 0 });
    const ev = eventsRows.rows![0].values!;
    const col = (name: string) => HEADERS.events.indexOf(name as never);
    expect(ev[col("id")].userEnteredValue?.stringValue).toBe("e1");
    expect(ev[col("date")].userEnteredValue?.stringValue).toBe("2027-01-10");
    expect(ev[col("year")].userEnteredValue?.numberValue).toBe(2027);
    expect(ev[col("month")].userEnteredValue?.numberValue).toBe(1);
    expect(ev[col("status")].userEnteredValue?.stringValue).toBe("draft");
    expect(ev[col("worship_leader")].userEnteredValue?.formulaValue).toBe(`=IF('Song Lineup'!F522="","",'Song Lineup'!F522)`);

    const [lineupRows] = cellsFor(plan.requests, LN);
    expect(lineupRows.start).toEqual({ sheetId: LN, rowIndex: 373, columnIndex: 0 });
    expect(lineupRows.rows).toHaveLength(6);
    const lcol = (name: string) => HEADERS.lineup.indexOf(name as never);
    lineupRows.rows!.forEach((row, i) => {
      const v = row.values!;
      expect(v[lcol("slot_order")].userEnteredValue?.numberValue).toBe(i + 1);
      expect(v[lcol("slot")].userEnteredValue?.stringValue).toBe(SLOT_NAMES[i]);
      expect(v[lcol("event_id")].userEnteredValue?.stringValue).toBe("e1");
      // song_title uses the existing template pattern; others fall back to the default — both target the right cell.
      expect(v[lcol("song_title")].userEnteredValue?.formulaValue).toBe(`=IF('Song Lineup'!B${523 + i}="","",'Song Lineup'!B${523 + i})`);
      expect(parseFormulaTarget(v[lcol("key")].userEnteredValue?.formulaValue, "Song Lineup")).toEqual({ col: 3, row: 523 + i });
      expect(parseFormulaTarget(v[lcol("submitted_by")].userEnteredValue?.formulaValue, "Song Lineup")).toEqual({ col: 7, row: 523 + i });
      expect(v[lcol("slides_ready")].userEnteredValue?.boolValue).toBe(false);
    });
  });

  it("grows grids that are too small, before anything else", () => {
    // Song Lineup (525 rows) and Events (63 rows, full) must grow; Lineup (1000 rows) has room.
    const plan = buildAppendPlan(ctx({ rowCount: 525 }), [spec("e1", "2027-01-10")], "NOW");
    const k = kinds(plan.requests);
    expect(k.filter((x) => x === "appendDimension")).toHaveLength(2);
    expect(k.slice(0, 2)).toEqual(["appendDimension", "appendDimension"]);
    expect(plan.requests[1].appendDimension).toMatchObject({ sheetId: EV });
    expect(plan.requests[0].appendDimension).toMatchObject({ sheetId: SL, dimension: "ROWS" });
    expect(plan.requests[0].appendDimension!.length).toBeGreaterThanOrEqual(530 - 525);
  });

  it("copies row heights from the template block", () => {
    const plan = buildAppendPlan(ctx(), [spec("e1", "2027-01-10")], "NOW");
    const heights = plan.requests.filter((r) => r.updateDimensionProperties).map((r) => r.updateDimensionProperties!);
    expect(heights).toHaveLength(8);
    expect(heights[0]).toMatchObject({ range: { startIndex: 521, endIndex: 522 }, properties: { pixelSize: 32 } });
  });

  it("writes month names when the existing rows use names", () => {
    const c = ctx();
    c.events.monthStyle = "name";
    const plan = buildAppendPlan(c, [spec("e1", "2027-01-10")], "NOW");
    const [eventsRows] = cellsFor(plan.requests, EV);
    expect(eventsRows.rows![0].values![HEADERS.events.indexOf("month")].userEnteredValue?.stringValue).toBe("January");
  });

  it("never touches existing rows", () => {
    const plan = buildAppendPlan(ctx(), [spec("e1", "2027-01-10"), spec("e2", "2027-02-07")], "NOW");
    for (const r of plan.requests) {
      const ranges = [r.copyPaste?.destination, r.mergeCells?.range, r.unmergeCells?.range].filter(Boolean) as sheets_v4.Schema$GridRange[];
      for (const g of ranges) if (g.sheetId === SL) expect(g.startRowIndex!).toBeGreaterThanOrEqual(521);
      if (r.updateCells?.start?.sheetId === SL) expect(r.updateCells.start.rowIndex!).toBeGreaterThanOrEqual(521);
      if (r.updateCells?.start?.sheetId === EV) expect(r.updateCells.start.rowIndex!).toBe(63);
      if (r.updateCells?.start?.sheetId === LN) expect(r.updateCells.start.rowIndex!).toBe(373);
    }
  });

  it("inserts rows above a footer below the last block instead of writing after it", () => {
    // Real layout: last block header 510, slots 511–516, spacer 517, footer 518.
    const plan = buildAppendPlan(
      ctx({ templateHeaderRow: 510, lastBlockEndRow: 516, lastUsedRow: 518, rowCount: 518, existingBanners: ["JANUARY 2028"] }),
      [spec("e1", "2028-01-02"), spec("e2", "2028-01-09")],
      "NOW",
    );
    expect(plan.requests.find((r) => r.insertDimension)?.insertDimension).toEqual({
      range: { sheetId: SL, dimension: "ROWS", startIndex: 517, endIndex: 533 },
      inheritFromBefore: false,
    });
    expect(plan.requests.some((r) => r.appendDimension?.sheetId === SL)).toBe(false);
    expect(plan.placements.map((p) => p.headerRow)).toEqual([518, 526]);
  });

  describe("date order", () => {
    // Banner DECEMBER 2026 (9), Dec 14 (10), Dec 15 (18), banner JANUARY 2027 (26),
    // Jan 3 (27, last block, ends 33), spacer 34, footer 35.
    const ordered = () =>
      ctx({
        templateHeaderRow: 27,
        lastBlockEndRow: 33,
        lastUsedRow: 35,
        rowCount: 600,
        existingBanners: ["DECEMBER 2026", "JANUARY 2027"],
        blocks: [
          { headerRow: 10, date: "2026-12-14" },
          { headerRow: 18, date: "2026-12-15" },
          { headerRow: 27, date: "2027-01-03" },
        ],
        bannerRows: [
          { row: 9, label: "DECEMBER 2026" },
          { row: 26, label: "JANUARY 2027" },
        ],
      });
    const inserts = (plan: ReturnType<typeof buildAppendPlan>) =>
      plan.requests
        .filter((r) => r.insertDimension)
        .map((r) => [
          r.insertDimension!.range!.startIndex! + 1,
          r.insertDimension!.range!.endIndex! - r.insertDimension!.range!.startIndex!,
        ]);

    it("puts each service at its date: after its month banner, before the next month's banner, or at the end", () => {
      const plan = buildAppendPlan(
        ordered(),
        [spec("jan10", "2027-01-10"), spec("dec6", "2026-12-06"), spec("dec27", "2026-12-27")],
        "NOW",
      );
      // Inserted bottom-up: end (35), before the JANUARY banner (26), right after the DECEMBER banner (10).
      expect(inserts(plan)).toEqual([
        [35, 8],
        [26, 8],
        [10, 8],
      ]);
      expect(plan.bannersAdded).toEqual([]);
      // Final rows: Dec 6 at 10; Dec 27 at 26 + 8 = 34; Jan 10 at 35 + 16 = 51 (after Jan 3, which moved to 43).
      const at = Object.fromEntries(plan.placements.map((p) => [p.eventId, p.headerRow]));
      expect(at).toEqual({ dec6: 10, dec27: 34, jan10: 51 });
      // Events/Lineup formulas point at the final rows.
      const [eventsRows] = cellsFor(plan.requests, EV);
      const leader = (i: number) => eventsRows.rows![i].values![HEADERS.events.indexOf("worship_leader")].userEnteredValue?.formulaValue;
      expect([leader(0), leader(1), leader(2)].map((f) => parseFormulaTarget(f, "Song Lineup")?.row)).toEqual([10, 34, 51]);
    });

    it("copies formatting from the template block wherever earlier inserts moved it", () => {
      const plan = buildAppendPlan(ordered(), [spec("dec6", "2026-12-06"), spec("dec27", "2026-12-27")], "NOW");
      const sources = plan.requests.filter((r) => r.copyPaste).map((r) => r.copyPaste!.source!.startRowIndex! + 1);
      // Dec 27 chunk (at 26) pastes after 8 rows were inserted at 26 → template header 27 is at 35;
      // Dec 6 chunk (at 10) after another 8 above it → 43. Each: header, 6 slot rows, spacer.
      const block = (h: number) => [h, ...Array(6).fill(h + 1), h + 7];
      expect(sources).toEqual([...block(35), ...block(43)]);
    });

    it("adds a missing month's banner at the right place", () => {
      const plan = buildAppendPlan(ordered(), [spec("nov29", "2026-11-29")], "NOW");
      expect(plan.bannersAdded).toEqual(["NOVEMBER 2026"]);
      expect(inserts(plan)).toEqual([[9, 9]]); // before the DECEMBER banner: 1 banner row + 8 block rows
      expect(plan.placements[0].headerRow).toBe(10);
      const [banner] = cellsFor(plan.requests, SL);
      expect(banner.start?.rowIndex).toBe(8);
      expect(banner.rows![0].values![0].userEnteredValue?.stringValue).toBe("NOVEMBER 2026");
    });
  });

  it("builds blocks with any number of slots", () => {
    const youth = { ...spec("y1", "2027-01-10", "Youth Service"), slots: ["Opener", "Worship", "Response"], slotIds: ["a", "b", "c"] };
    const plan = buildAppendPlan(ctx(), [youth], "NOW");
    expect(describeEvent({ date: "2027-01-10", eventType: "Youth Service" })).toEqual({
      title: "Youth Service",
      headerText: "YOUTH SERVICE  •  Sun, January 10, 2027",
    });
    // header 522, slots 523–525, spacer 526 → 5 rows
    expect(plan.placements[0]).toMatchObject({ headerRow: 522, slotRows: [523, 524, 525], lineupRows: [374, 375, 376] });
    const [block] = cellsFor(plan.requests, SL);
    expect(block.rows!.slice(1).map((r) => r.values![0].userEnteredValue?.stringValue)).toEqual(["Opener", "Worship", "Response"]);
    const [lineupRows] = cellsFor(plan.requests, LN);
    expect(lineupRows.rows).toHaveLength(3);
    const pastes = plan.requests.filter((r) => r.copyPaste).map((r) => r.copyPaste!.destination!.startRowIndex! + 1);
    expect(pastes).toEqual([522, 523, 524, 525, 526]);
  });

  it("returns no requests for an empty list", () => {
    expect(buildAppendPlan(ctx(), []).requests).toEqual([]);
  });
});
