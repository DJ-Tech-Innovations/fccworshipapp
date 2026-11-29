import type { Song } from "./db/types";

/**
 * Bulk song import: turns a CSV file, an Excel sheet or the "Song Import" tab
 * into library songs. Pure functions, used by the browser and the server.
 *
 * Columns follow the song library (the hidden "Songs" tab):
 *   title · artist · default_key · chords_url · lyrics · chordpro
 * Friendly headings work too ("Song Title", "Artist / Version", "Key", "Link"…).
 * Only a title is required; anything left blank gets a default (see importSongs).
 */

export type SongField = keyof Song;

export const IMPORT_FIELDS: { field: SongField; header: string; label: string }[] = [
  { field: "title", header: "title", label: "Title" },
  { field: "artist", header: "artist", label: "Artist / version" },
  { field: "defaultKey", header: "default_key", label: "Default key" },
  { field: "chordsUrl", header: "chords_url", label: "Chords link" },
  { field: "lyrics", header: "lyrics", label: "Lyrics" },
  { field: "chordpro", header: "chordpro", label: "Chord chart (ChordPro)" },
];

const ALIASES: Record<SongField, string[]> = {
  title: ["title", "song", "songtitle", "song name", "songname", "name"],
  artist: ["artist", "artistversion", "artist/version", "version", "artists", "by", "singer", "band"],
  defaultKey: ["defaultkey", "key", "songkey", "originalkey"],
  chordsUrl: ["chordsurl", "chords", "chordslink", "chordlink", "link", "url", "chordsheet"],
  lyrics: ["lyrics", "lyric", "words"],
  chordpro: ["chordpro", "chordchart", "chart", "chordprochart"],
};

const norm = (h: unknown) =>
  String(h ?? "")
    .toLowerCase()
    .replace(/[\s_\-./()]+/g, "");

const ALIAS_LOOKUP = new Map<string, SongField>(
  (Object.entries(ALIASES) as [SongField, string[]][]).flatMap(([field, names]) => names.map((n) => [norm(n), field] as const)),
);

export type ImportCell = string | number | boolean | Date | null | undefined;

export interface ImportRow {
  /** Row number in the file or tab (1-based, as people see it). */
  row: number;
  song: Song;
}

export interface ImportProblem {
  row: number;
  message: string;
}

export interface ParsedImport {
  rows: ImportRow[];
  problems: ImportProblem[];
  /** Which library field each recognised column feeds. */
  columns: SongField[];
}

function cellText(v: ImportCell): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\r\n?/g, "\n").trim();
}

/**
 * Reads a grid (first non-empty row = headings) into songs. Rows without a
 * title are skipped with a note; repeated titles keep the last non-blank value
 * of each column.
 */
export function rowsToSongs(grid: ImportCell[][], firstRowNumber = 1): ParsedImport {
  const problems: ImportProblem[] = [];
  const headerAt = grid.findIndex((r) => r.some((c) => cellText(c)));
  if (headerAt < 0) return { rows: [], problems: [{ row: firstRowNumber, message: "The file is empty." }], columns: [] };

  const colField = new Map<number, SongField>();
  grid[headerAt].forEach((h, i) => {
    const f = ALIAS_LOOKUP.get(norm(h));
    if (f && ![...colField.values()].includes(f)) colField.set(i, f);
  });
  if (![...colField.values()].includes("title")) {
    return {
      rows: [],
      problems: [{ row: firstRowNumber + headerAt, message: 'No "title" column found. The first row must have the column headings.' }],
      columns: [...colField.values()],
    };
  }

  const byTitle = new Map<string, ImportRow>();
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    if (!cells.some((c) => cellText(c))) continue;
    const rowNo = firstRowNumber + i;
    const song: Song = { title: "", artist: "", defaultKey: "", chordsUrl: "", lyrics: "", chordpro: "" };
    for (const [col, field] of colField) song[field] = cellText(cells[col]);
    song.title = song.title.replace(/\s+/g, " ");
    if (!song.title) {
      problems.push({ row: rowNo, message: "No title, skipped." });
      continue;
    }
    const k = song.title.toLowerCase();
    const prev = byTitle.get(k);
    if (prev) {
      for (const f of Object.keys(song) as SongField[]) if (f !== "title" && song[f]) prev.song[f] = song[f];
      problems.push({ row: rowNo, message: `"${song.title}" is also on row ${prev.row}; the two rows were combined.` });
    } else {
      byTitle.set(k, { row: rowNo, song });
    }
  }
  return { rows: [...byTitle.values()], problems, columns: [...colField.values()] };
}

/** Minimal RFC 4180 CSV reader: quotes, "" escapes, line breaks inside quotes, BOM, `,` `;` or tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function csvField(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** A CSV with the library's column headings and one filled-in example row. */
export function templateCsv(): string {
  const example: Record<SongField, string> = {
    title: "Way Maker",
    artist: "Sinach",
    defaultKey: "E",
    chordsUrl: "https://example.com/way-maker-chords",
    lyrics: "You are here, moving in our midst\nI worship You, I worship You",
    chordpro: "",
  };
  return [IMPORT_FIELDS.map((f) => f.header), IMPORT_FIELDS.map((f) => example[f.field])]
    .map((r) => r.map(csvField).join(","))
    .join("\r\n");
}

/** "bb" → "Bb", "f#M" → "F#m" when it matches the sheet's Key list; otherwise unchanged. */
export function matchKey(key: string, options: readonly string[]): string {
  const k = key.trim();
  if (!k) return "";
  return options.find((o) => o.toLowerCase() === k.toLowerCase()) ?? k;
}

/** Most recent artist and most used key per title, from past lineups. */
export function lineupDefaults(
  slots: { song_title: string; artist_version: string; key: string; updatedAt: string }[],
): Map<string, { artist: string; key: string }> {
  const sorted = [...slots].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const acc = new Map<string, { artist: string; keys: Map<string, number> }>();
  for (const s of sorted) {
    const k = s.song_title.trim().toLowerCase();
    if (!k) continue;
    const e = acc.get(k) ?? { artist: "", keys: new Map() };
    if (!e.artist && s.artist_version) e.artist = s.artist_version;
    if (s.key) e.keys.set(s.key, (e.keys.get(s.key) ?? 0) + 1);
    acc.set(k, e);
  }
  const out = new Map<string, { artist: string; key: string }>();
  for (const [k, e] of acc) out.set(k, { artist: e.artist, key: [...e.keys.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "" });
  return out;
}
