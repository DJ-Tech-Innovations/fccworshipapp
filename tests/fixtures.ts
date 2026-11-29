import { HEADERS } from "@/lib/db/schema";
import { SLOT_FIELDS, SLOT_NAMES } from "@/lib/constants";
import type { Cell } from "@/lib/db/table";

const COLS = ["B", "C", "D", "E", "F", "G", "H"];

/** Two events in FORMULA render, laid out like the real sheet (blocks start at row 10). */
export function formulaGrids() {
  const events: Cell[][] = [[...HEADERS.events]];
  const lineup: Cell[][] = [[...HEADERS.lineup]];
  const defs = [
    { id: "ev-1", date: "2026-12-14", type: "Sambang Gabi", title: "Sambang Gabi Night 1", header: 10 },
    { id: "ev-2", date: "2026-12-15", type: "Sambang Gabi", title: "Sambang Gabi Night 2", header: 18 },
  ];
  for (const d of defs) {
    events.push([d.id, d.date, 2026, 12, d.type, d.title, `=IF('Song Lineup'!F${d.header}="","",'Song Lineup'!F${d.header})`, "draft", ""]);
    SLOT_NAMES.forEach((slot, i) => {
      const row = d.header + 1 + i;
      lineup.push([
        `${d.id}-s${i + 1}`,
        d.id,
        d.date,
        2026,
        12,
        d.type,
        d.title,
        i + 1,
        slot,
        ...SLOT_FIELDS.map((_, k) => `=IF('Song Lineup'!${COLS[k]}${row}="","",'Song Lineup'!${COLS[k]}${row})`),
        false,
        "",
      ]);
    });
  }
  return { events, lineup };
}
