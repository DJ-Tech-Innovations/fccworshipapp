import { quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { invalidate, TAGS } from "./cache";
import { parseLineup, parseSongs } from "./parse";
import { appendRows, batchUpdate, batchWriteValues, deleteRows, getSheetProps, readTables, type ValueWrite } from "./sheets";
import { songSchema } from "../validation";
import { lineupDefaults, matchKey, rowsToSongs, type ImportProblem } from "../song-import";
import { HEADERS, TABS } from "./schema";
import { isSheetError, raw, rowFromRecord, str } from "./table";
import { NotFoundError, type Song } from "./types";

const toRecord = (s: Song) => ({
  title: s.title.trim(),
  artist: s.artist,
  default_key: s.defaultKey,
  chords_url: s.chordsUrl,
  lyrics: s.lyrics,
  chordpro: s.chordpro,
});

async function freshSongsTable() {
  await ensureBootstrapped();
  return (await readTables([TABS.songs]))[TABS.songs];
}

/**
 * Inserts or updates a song (matched by title, case-insensitive).
 * With `onlyIfMissing`, existing songs are left untouched.
 */
export async function upsertSong(song: Song, opts: { onlyIfMissing?: boolean } = {}): Promise<"created" | "updated" | "unchanged"> {
  const t = await freshSongsTable();
  const key = song.title.trim().toLowerCase();
  const row = t.rows.find((r) => str(t, r, "title").toLowerCase() === key);
  const headers = t.headers.length ? t.headers : [...HEADERS.songs];
  if (row) {
    if (opts.onlyIfMissing) return "unchanged";
    const existing = parseSongs({ ...t, rows: [row] })[0];
    const merged: Song = { ...existing, ...song, title: existing.title };
    await batchWriteValues([{ range: `${quoteSheet(TABS.songs)}!A${row.sheetRow}`, values: [rowFromRecord(headers, toRecord(merged))] }]);
    invalidate(TAGS.songs);
    return "updated";
  }
  await appendRows(TABS.songs, [rowFromRecord(headers, toRecord(song))]);
  invalidate(TAGS.songs);
  return "created";
}

/** Adds any titles not yet in the library (used after lineup saves). */
export async function addMissingSongs(songs: Pick<Song, "title" | "artist" | "defaultKey">[]): Promise<number> {
  const wanted = songs.filter((s) => s.title.trim());
  if (wanted.length === 0) return 0;
  const t = await freshSongsTable();
  const have = new Set(t.rows.map((r) => str(t, r, "title").toLowerCase()));
  const seen = new Set<string>();
  const headers = t.headers.length ? t.headers : [...HEADERS.songs];
  const rows = wanted
    .filter((s) => {
      const k = s.title.trim().toLowerCase();
      if (have.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((s) =>
      rowFromRecord(
        headers,
        toRecord({ title: s.title, artist: s.artist, defaultKey: s.defaultKey, chordsUrl: "", lyrics: "", chordpro: "" }),
      ),
    );
  await appendRows(TABS.songs, rows);
  if (rows.length) invalidate(TAGS.songs);
  return rows.length;
}

export async function deleteSong(title: string): Promise<void> {
  const t = await freshSongsTable();
  const key = title.trim().toLowerCase();
  const rows = t.rows.filter((r) => str(t, r, "title").toLowerCase() === key).map((r) => r.sheetRow);
  if (rows.length === 0) throw new NotFoundError("Song not found.");
  await deleteRows(TABS.songs, rows);
  invalidate(TAGS.songs);
}

export interface ImportSummary {
  created: number;
  updated: number;
  unchanged: number;
  /** Titles added or changed, in import order. */
  titles: string[];
}

/**
 * Adds many songs at once (one read, one write, one append).
 *
 * - New songs: blank artist / default key are filled from past lineups (most
 *   recent artist, most used key), like the library's first-run seeding.
 * - Existing songs (same title, any case): with `updateExisting`, filled-in
 *   cells replace the library's values and blank cells keep them; otherwise
 *   they are left alone.
 * - Keys are matched to the sheet's Key list ("bb" → "Bb").
 */
export async function importSongs(songs: Song[], opts: { updateExisting: boolean; keyOptions: readonly string[] }): Promise<ImportSummary> {
  await ensureBootstrapped();
  const tables = await readTables([TABS.songs, TABS.lineup]);
  const t = tables[TABS.songs];
  const headers = t.headers.length ? t.headers : [...HEADERS.songs];
  const existing = new Map(t.rows.map((r) => [str(t, r, "title").toLowerCase(), r] as const));
  const defaults = lineupDefaults(parseLineup(tables[TABS.lineup]));

  const writes: ValueWrite[] = [];
  const appends: ReturnType<typeof rowFromRecord>[] = [];
  const summary: ImportSummary = { created: 0, updated: 0, unchanged: 0, titles: [] };
  const seen = new Set<string>();

  for (const raw of songs) {
    const title = raw.title.trim();
    const k = title.toLowerCase();
    if (!title || seen.has(k)) continue;
    seen.add(k);
    const song: Song = { ...raw, title, defaultKey: matchKey(raw.defaultKey, opts.keyOptions) };
    const row = existing.get(k);
    if (row) {
      if (!opts.updateExisting) {
        summary.unchanged++;
        continue;
      }
      const current = parseSongs({ ...t, rows: [row] })[0];
      const merged: Song = { ...current };
      for (const f of ["artist", "defaultKey", "chordsUrl", "lyrics", "chordpro"] as const) if (song[f]) merged[f] = song[f];
      if ((Object.keys(merged) as (keyof Song)[]).every((f) => merged[f] === current[f])) {
        summary.unchanged++;
        continue;
      }
      writes.push({ range: `${quoteSheet(TABS.songs)}!A${row.sheetRow}`, values: [rowFromRecord(headers, toRecord(merged))] });
      summary.updated++;
      summary.titles.push(current.title);
    } else {
      const d = defaults.get(k);
      appends.push(
        rowFromRecord(headers, toRecord({ ...song, artist: song.artist || d?.artist || "", defaultKey: song.defaultKey || d?.key || "" })),
      );
      summary.created++;
      summary.titles.push(title);
    }
  }

  if (writes.length) await batchWriteValues(writes);
  if (appends.length) await appendRows(TABS.songs, appends);
  if (writes.length || appends.length) invalidate(TAGS.songs);
  return summary;
}

export interface TabImportResult extends ImportSummary {
  problems: ImportProblem[];
  /** Rows left in the "Song Import" tab (the ones with problems). */
  remaining: number;
}

/**
 * Imports the rows typed or pasted into the visible "Song Import" tab.
 * Imported rows are removed from the tab; rows that couldn't be imported stay,
 * with the reason in the "import_status" column.
 */
export async function importSongsFromTab(opts: { updateExisting: boolean; keyOptions: readonly string[] }): Promise<TabImportResult> {
  await ensureBootstrapped();
  const tab = (await readTables([TABS.songImport]))[TABS.songImport];
  const statusCol = tab.idx.import_status;
  // Read the grid without the app's status column so it is never imported.
  const width = Math.max(tab.headers.length, ...tab.rows.map((r) => r.cells.length));
  const grid: (string | number | boolean | null | undefined)[][] = [];
  grid[0] = tab.headers.map((h, i) => (i === statusCol ? "" : h));
  for (const r of tab.rows) grid[r.sheetRow - 1] = Array.from({ length: width }, (_, i) => (i === statusCol ? "" : r.cells[i]));
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];

  const parsed = rowsToSongs(grid, 1);
  const valid: Song[] = [];
  for (const r of parsed.rows) {
    const res = songSchema.safeParse(r.song);
    if (res.success) valid.push(res.data);
    else parsed.problems.push({ row: r.row, message: `"${r.song.title}": ${res.error.issues[0]?.message ?? "invalid"}` });
  }
  const summary = await importSongs(valid, opts);

  // Rows with a problem stay (moved up, with the reason); everything else is
  // cleared. Cells are blanked rather than rows deleted, so the tab keeps its
  // size and its Key dropdown.
  const problemRows = new Map<number, string>();
  for (const p of parsed.problems) {
    // Combined duplicates were imported together with the first row.
    if (p.row > 1 && !/were combined/.test(p.message)) problemRows.set(p.row, p.message);
  }
  const lastRow = Math.max(1, ...tab.rows.map((r) => r.sheetRow));
  if (parsed.columns.includes("title") && lastRow > 1) {
    const outWidth = Math.max(width, (statusCol ?? -1) + 1);
    const kept = tab.rows
      .filter((r) => problemRows.has(r.sheetRow))
      .map((r) =>
        Array.from({ length: outWidth }, (_, i) => (i === statusCol ? (problemRows.get(r.sheetRow) ?? "") : String(r.cells[i] ?? ""))),
      );
    const blank = Array.from({ length: lastRow - 1 - kept.length }, () => Array.from({ length: outWidth }, () => ""));
    await batchWriteValues([{ range: `${quoteSheet(TABS.songImport)}!A2`, values: [...kept, ...blank] }]);
  }
  return { ...summary, problems: parsed.problems, remaining: problemRows.size };
}

/**
 * Formats a newly created "Song Import" tab: bold headings and a Key dropdown
 * (the same list as "Song Lineup") in the default_key column. Best effort.
 */
export async function setupSongImportTab(keyOptions: readonly string[]): Promise<void> {
  const props = (await getSheetProps(true))[TABS.songImport];
  if (!props) return;
  const keyCol = HEADERS.songImport.indexOf("default_key");
  await batchUpdate([
    {
      setDataValidation: {
        range: {
          sheetId: props.sheetId,
          startRowIndex: 1,
          endRowIndex: props.rowCount,
          startColumnIndex: keyCol,
          endColumnIndex: keyCol + 1,
        },
        rule: {
          condition: { type: "ONE_OF_LIST", values: keyOptions.map((k) => ({ userEnteredValue: k })) },
          strict: false,
          showCustomUi: true,
        },
      },
    },
  ]);
}

export interface LibrarySyncResult {
  /** Lineup songs that were missing from the "Songs" tab and were added. */
  added: number;
  /** Rows whose error cells ("#REF!"…) were cleared. */
  cleaned: number;
  /** Rows removed because their title was an error. */
  removed: number;
}

/**
 * Makes the hidden "Songs" tab the complete song library:
 * - adds every song title used in a lineup that isn't in the tab yet
 *   (with the most recent artist and most used key as defaults);
 * - clears formula errors such as "#REF!" from song rows, filling a blank
 *   artist/key from past lineups;
 * - removes rows whose title is an error.
 * Does nothing when the tab is already clean and complete.
 */
export async function syncSongLibrary(): Promise<LibrarySyncResult> {
  await ensureBootstrapped();
  const tables = await readTables([TABS.songs, TABS.lineup]);
  const t = tables[TABS.songs];
  const headers = t.headers.length ? t.headers : [...HEADERS.songs];
  const lineup = parseLineup(tables[TABS.lineup]);
  const defaults = lineupDefaults(lineup);
  const songCols = ["title", ...HEADERS.songs.filter((h) => h !== "title")];

  const writes: ValueWrite[] = [];
  const removeRows: number[] = [];
  const have = new Set<string>();
  for (const r of t.rows) {
    const title = str(t, r, "title");
    if (!title) {
      // An error title ("#REF!") is not a song; truly empty rows are skipped by toTable.
      if (isSheetError(raw(t, r, "title"))) removeRows.push(r.sheetRow);
      continue;
    }
    have.add(title.toLowerCase());
    if (!songCols.some((c) => isSheetError(raw(t, r, c)))) continue;
    const song = parseSongs({ ...t, rows: [r] })[0];
    const d = defaults.get(title.toLowerCase());
    const cleaned: Song = { ...song, artist: song.artist || d?.artist || "", defaultKey: song.defaultKey || d?.key || "" };
    writes.push({ range: `${quoteSheet(TABS.songs)}!A${r.sheetRow}`, values: [rowFromRecord(headers, toRecord(cleaned))] });
  }

  const titles = new Map<string, string>();
  for (const s of [...lineup].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const title = s.song_title.trim();
    if (title && !have.has(title.toLowerCase()) && !titles.has(title.toLowerCase())) titles.set(title.toLowerCase(), title);
  }
  const appends = [...titles.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((title) => {
      const d = defaults.get(title.toLowerCase());
      return rowFromRecord(
        headers,
        toRecord({ title, artist: d?.artist ?? "", defaultKey: d?.key ?? "", chordsUrl: "", lyrics: "", chordpro: "" }),
      );
    });

  // Rewrite rows first (row numbers are still valid), then delete, then append.
  if (writes.length) await batchWriteValues(writes);
  if (removeRows.length) await deleteRows(TABS.songs, removeRows);
  if (appends.length) await appendRows(TABS.songs, appends);
  if (writes.length || removeRows.length || appends.length) invalidate(TAGS.songs);
  return { added: appends.length, cleaned: writes.length, removed: removeRows.length };
}
