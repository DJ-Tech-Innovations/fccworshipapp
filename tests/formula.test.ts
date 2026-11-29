import { describe, expect, it } from "vitest";
import { colToIndex, indexToCol, parseA1Cell } from "@/lib/db/a1";
import { defaultMirrorFormula, parseFormulaTarget, retargetFormula } from "@/lib/db/formula";

const SL = "Song Lineup";

describe("A1 helpers", () => {
  it("converts column letters both ways", () => {
    expect(colToIndex("A")).toBe(0);
    expect(colToIndex("H")).toBe(7);
    expect(colToIndex("Z")).toBe(25);
    expect(colToIndex("AA")).toBe(26);
    expect(colToIndex("AZ")).toBe(51);
    for (const i of [0, 7, 25, 26, 51, 701, 702]) expect(colToIndex(indexToCol(i))).toBe(i);
  });

  it("parses A1 cells with anchors", () => {
    expect(parseA1Cell("B11")).toEqual({ col: 1, row: 11 });
    expect(parseA1Cell("$F$5")).toEqual({ col: 5, row: 5 });
    expect(() => parseA1Cell("11B")).toThrow();
  });
});

describe("parseFormulaTarget", () => {
  it("reads the standard IF mirror formula", () => {
    expect(parseFormulaTarget(`=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`, SL)).toEqual({ col: 1, row: 11 });
  });

  it("reads a plain reference", () => {
    expect(parseFormulaTarget(`='Song Lineup'!F10`, SL)).toEqual({ col: 5, row: 10 });
  });

  it("handles $ anchors and lowercase column letters", () => {
    expect(parseFormulaTarget(`=IF('Song Lineup'!$h$203="","",'Song Lineup'!$H$203)`, SL)).toEqual({ col: 7, row: 203 });
  });

  it("ignores references to other sheets", () => {
    expect(parseFormulaTarget(`=IF(Events!B2="","",'Song Lineup'!D14)`, SL)).toEqual({ col: 3, row: 14 });
    expect(parseFormulaTarget(`=Events!B2`, SL)).toBeNull();
  });

  it("returns null for ambiguous or non-formula values", () => {
    expect(parseFormulaTarget(`='Song Lineup'!B11&'Song Lineup'!C11`, SL)).toBeNull();
    expect(parseFormulaTarget("Amazing Grace", SL)).toBeNull();
    expect(parseFormulaTarget("", SL)).toBeNull();
    expect(parseFormulaTarget(42, SL)).toBeNull();
    expect(parseFormulaTarget(undefined, SL)).toBeNull();
  });

  it("does not treat ranges as single-cell targets", () => {
    expect(parseFormulaTarget(`=COUNTA('Song Lineup'!B11:B16)`, SL)).toBeNull();
  });

  it("handles sheet names with escaped quotes", () => {
    expect(parseFormulaTarget(`='Leader''s Sheet'!C3`, "Leader's Sheet")).toEqual({ col: 2, row: 3 });
  });
});

describe("retargetFormula", () => {
  it("keeps the template's shape and points at the new cell", () => {
    const t = `=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`;
    expect(retargetFormula(t, SL, { col: 1, row: 512 })).toBe(`=IF('Song Lineup'!B512="","",'Song Lineup'!B512)`);
    expect(retargetFormula(t, SL, { col: 4, row: 9 })).toBe(`=IF('Song Lineup'!E9="","",'Song Lineup'!E9)`);
  });

  it("preserves $ anchors and other-sheet references", () => {
    const t = `=IF(ISBLANK('Song Lineup'!$F$5),Events!A1,'Song Lineup'!$F$5)`;
    expect(retargetFormula(t, SL, { col: 5, row: 77 })).toBe(`=IF(ISBLANK('Song Lineup'!$F$77),Events!A1,'Song Lineup'!$F$77)`);
  });

  it("round-trips with the parser", () => {
    const t = `=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`;
    const target = { col: 6, row: 1000 };
    expect(parseFormulaTarget(retargetFormula(t, SL, target), SL)).toEqual(target);
  });

  it("throws when the template has no reference to the sheet", () => {
    expect(() => retargetFormula("=1+1", SL, { col: 1, row: 1 })).toThrow();
  });

  it("builds a default mirror formula", () => {
    expect(defaultMirrorFormula(SL, { col: 1, row: 11 })).toBe(`=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`);
  });
});
