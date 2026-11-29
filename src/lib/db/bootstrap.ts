import { parseLineup } from "./parse";
import { appendRows, ensureAppTabs, readTables } from "./sheets";
import { TABS } from "./schema";
import { rowFromRecord } from "./table";
import { HEADERS } from "./schema";

/**
 * First-run setup: creates missing app tabs and, if the hidden "Songs" tab was
 * just created, seeds it with the distinct song titles already in "Lineup"
 * (most recent artist/version, most used key).
 */
export async function ensureBootstrapped(): Promise<void> {
  const created = await ensureAppTabs();
  if (!created.includes(TABS.songs)) return;

  const tables = await readTables([TABS.lineup]);
  const slots = parseLineup(tables[TABS.lineup]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const byTitle = new Map<string, { title: string; artist: string; keys: Map<string, number> }>();
  for (const s of slots) {
    const title = s.song_title.trim();
    if (!title) continue;
    const k = title.toLowerCase();
    const entry = byTitle.get(k) ?? { title, artist: "", keys: new Map() };
    if (!entry.artist && s.artist_version) entry.artist = s.artist_version;
    if (s.key) entry.keys.set(s.key, (entry.keys.get(s.key) ?? 0) + 1);
    byTitle.set(k, entry);
  }
  const rows = [...byTitle.values()]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((e) => {
      const topKey = [...e.keys.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
      return rowFromRecord([...HEADERS.songs], { title: e.title, artist: e.artist, default_key: topKey });
    });
  await appendRows(TABS.songs, rows);
}
