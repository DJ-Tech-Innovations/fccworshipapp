import { describe, expect, it } from "vitest";
import { parseSongs } from "@/lib/db/parse";
import { HEADERS } from "@/lib/db/schema";
import { isSheetError, toTable } from "@/lib/db/table";

describe("sheet formula errors", () => {
  it("recognises Sheets error values", () => {
    for (const v of ["#REF!", "#N/A", "#VALUE!", "#DIV/0!", "#NAME?", "#ERROR!", " #ref! "]) expect(isSheetError(v)).toBe(true);
    for (const v of ["REF", "#1 Song", "Hash #REF! inside", "", 3, null]) expect(isSheetError(v)).toBe(false);
  });

  it("reads errors as empty, so #REF! rows and keys never reach the app", () => {
    const t = toTable("Songs", [
      [...HEADERS.songs],
      ["#REF!", "#REF!", "#REF!"],
      ["Emmanuel", "HOPE FILIPINO WORSHIP", "#REF!"],
      ["Jesus My Everything", "Common Gathering", "D"],
    ]);
    expect(parseSongs(t).map((s) => [s.title, s.artist, s.defaultKey])).toEqual([
      ["Emmanuel", "HOPE FILIPINO WORSHIP", ""],
      ["Jesus My Everything", "Common Gathering", "D"],
    ]);
  });
});
