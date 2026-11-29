/** A1-notation helpers. Rows are 1-based (as in A1), columns are 0-based indexes. */

export interface CellRef {
  /** 0-based column index (A = 0). */
  col: number;
  /** 1-based row number. */
  row: number;
}

export function colToIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) throw new Error(`Invalid column letters: ${letters}`);
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

export function indexToCol(index: number): string {
  if (index < 0 || !Number.isInteger(index)) throw new Error(`Invalid column index: ${index}`);
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function cellToA1(ref: CellRef): string {
  return `${indexToCol(ref.col)}${ref.row}`;
}

export function parseA1Cell(a1: string): CellRef {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a1.trim());
  if (!m) throw new Error(`Invalid A1 cell: ${a1}`);
  return { col: colToIndex(m[1]), row: Number(m[2]) };
}

/** Quote a sheet name for use in A1 ranges: Song Lineup -> 'Song Lineup'. */
export function quoteSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function rangeA1(sheet: string, ref: CellRef): string {
  return `${quoteSheet(sheet)}!${cellToA1(ref)}`;
}
