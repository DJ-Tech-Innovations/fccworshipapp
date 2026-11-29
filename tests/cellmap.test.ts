import { describe, expect, it } from "vitest";
import { buildCellMap } from "@/lib/db/cellmap";
import { StructureError } from "@/lib/db/types";
import { formulaGrids } from "./fixtures";

describe("buildCellMap", () => {
  it("maps every (event, slot, field) to its Song Lineup cell", () => {
    const { events, lineup } = formulaGrids();
    const map = buildCellMap(events, lineup, 0);
    const ev2 = map.events["ev-2"];
    expect(ev2.eventsRow).toBe(3);
    expect(ev2.headerRow).toBe(18);
    expect(ev2.leaderRef).toEqual({ col: 5, row: 18 });
    expect(Object.keys(ev2.slots)).toHaveLength(6);
    expect(ev2.slots[1].refs.song_title).toEqual({ col: 1, row: 19 });
    expect(ev2.slots[3].refs.key).toEqual({ col: 3, row: 21 });
    expect(ev2.slots[6].refs.submitted_by).toEqual({ col: 7, row: 24 });
    expect(ev2.slots[6].lineupRow).toBe(13);
    expect(map.slotIndex["ev-1-s4"]).toEqual({ eventId: "ev-1", slotOrder: 4 });
  });

  it("captures templates, columns and last rows", () => {
    const { events, lineup } = formulaGrids();
    const map = buildCellMap(events, lineup, 0);
    expect(map.templates.leader).toBe(`=IF('Song Lineup'!F10="","",'Song Lineup'!F10)`);
    expect(map.templates.fields.song_title).toBe(`=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`);
    expect(map.eventsCols.status).toBe(7);
    expect(map.lineupCols.slides_ready).toBe(16);
    expect(map.lastRow).toEqual({ events: 3, lineup: 13 });
  });

  it("recovers a field whose formula was overwritten with a value", () => {
    const { events, lineup } = formulaGrids();
    lineup[2][11] = "G"; // ev-1 slot 2 "key" typed over the formula
    const map = buildCellMap(events, lineup, 0);
    expect(map.events["ev-1"].slots[2].refs.key).toEqual({ col: 3, row: 12 });
  });

  it("follows formulas when blocks are not where the defaults say", () => {
    const { events, lineup } = formulaGrids();
    events[1][6] = `='Song Lineup'!F40`;
    const map = buildCellMap(events, lineup, 0);
    expect(map.events["ev-1"].headerRow).toBe(40);
  });

  it("rejects tabs with missing headers", () => {
    const { events, lineup } = formulaGrids();
    lineup[0] = lineup[0].filter((h) => h !== "slot_order");
    expect(() => buildCellMap(events, lineup, 0)).toThrow(StructureError);
  });
});
