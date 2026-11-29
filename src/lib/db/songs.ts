import { quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { invalidate, TAGS } from "./cache";
import { parseSongs } from "./parse";
import { appendRows, batchWriteValues, deleteRows, readTables } from "./sheets";
import { HEADERS, TABS } from "./schema";
import { rowFromRecord, str } from "./table";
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
