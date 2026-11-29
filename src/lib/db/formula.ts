import { type CellRef, colToIndex, indexToCol, quoteSheet } from "./a1";

/**
 * Matches a cross-sheet cell reference such as:
 *   'Song Lineup'!B11   'Song Lineup'!$B$11   Events!C2   'It''s'!A1
 * Group 1: quoted sheet name (with '' escapes), group 2: bare sheet name,
 * group 3/5: optional $ anchors, group 4: column letters, group 6: row digits.
 */
const REF_RE = /(?:'((?:[^']|'')+)'|([A-Za-z0-9_.]+))!(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![\d:])/g;

interface RawRef extends CellRef {
  index: number;
  length: number;
  colAbs: string;
  rowAbs: string;
}

function findRefs(formula: string, sheetName: string): RawRef[] {
  const out: RawRef[] = [];
  for (const m of formula.matchAll(REF_RE)) {
    const name = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2];
    if (name !== sheetName) continue;
    out.push({
      col: colToIndex(m[4]),
      row: Number(m[6]),
      index: m.index ?? 0,
      length: m[0].length,
      colAbs: m[3],
      rowAbs: m[5],
    });
  }
  return out;
}

/**
 * Returns the single cell on `sheetName` that a formula reads from, e.g.
 * `=IF('Song Lineup'!B11="","",'Song Lineup'!B11)` -> { col: 1, row: 11 }.
 * Returns null when the value isn't a formula, references no cell on that
 * sheet, or references more than one distinct cell (ambiguous target).
 */
export function parseFormulaTarget(formula: unknown, sheetName: string): CellRef | null {
  if (typeof formula !== "string" || !formula.startsWith("=")) return null;
  const refs = findRefs(formula, sheetName);
  if (refs.length === 0) return null;
  const first = refs[0];
  const allSame = refs.every((r) => r.col === first.col && r.row === first.row);
  return allSame ? { col: first.col, row: first.row } : null;
}

/**
 * Rewrites every reference to `sheetName` in a template formula so it points
 * at `target`, keeping the formula's shape and any $ anchors. Used to give new
 * "Events"/"Lineup" rows exactly the same formula pattern as existing rows.
 */
export function retargetFormula(template: string, sheetName: string, target: CellRef): string {
  const refs = findRefs(template, sheetName);
  if (refs.length === 0) throw new Error(`Template formula has no reference to ${sheetName}`);
  let out = "";
  let cursor = 0;
  const prefix = quoteSheet(sheetName);
  for (const r of refs) {
    out += template.slice(cursor, r.index);
    out += `${prefix}!${r.colAbs}${indexToCol(target.col)}${r.rowAbs}${target.row}`;
    cursor = r.index + r.length;
  }
  return out + template.slice(cursor);
}

/** The default pattern used when no template formula is available. */
export function defaultMirrorFormula(sheetName: string, target: CellRef): string {
  const ref = `${quoteSheet(sheetName)}!${indexToCol(target.col)}${target.row}`;
  return `=IF(${ref}="","",${ref})`;
}
