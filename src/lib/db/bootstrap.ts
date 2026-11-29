import { parseLineup } from "./parse";
import { appendRows, ensureAppTabs, readTables } from "./sheets";
import { TABS } from "./schema";
import { rowFromRecord } from "./table";
import { HEADERS } from "./schema";
import { DEFAULT_ROLES } from "../auth/permissions";
import { DEFAULT_SERVICE_TYPES, joinSlots } from "../service-types";

/**
 * First-run setup: creates missing app tabs and, if the hidden "Songs" tab was
 * just created, seeds it with the distinct song titles already in "Lineup"
 * (most recent artist/version, most used key).
 */
let dropdownSynced = false;

export async function ensureBootstrapped(): Promise<void> {
  const created = await ensureAppTabs();
  if (!dropdownSynced) {
    dropdownSynced = true;
    try {
      // Imported lazily: roles.ts depends on this module.
      await (await import("./roles")).syncUsersRoleDropdown();
    } catch (err) {
      // Older Apps Script versions can't change dropdowns; everything else still works.
      console.warn("[roles] couldn't update the Users role dropdown:", err instanceof Error ? err.message : err);
    }
  }
  if (created.includes(TABS.roles)) {
    await appendRows(
      TABS.roles,
      DEFAULT_ROLES.map((r) =>
        rowFromRecord([...HEADERS.roles], {
          id: r.id,
          label: r.label,
          color: r.color,
          permissions: r.permissions.join(", "),
          show_on_login: r.showOnLogin,
        }),
      ),
    );
  }
  if (created.includes(TABS.serviceTypes)) {
    await appendRows(
      TABS.serviceTypes,
      DEFAULT_SERVICE_TYPES.map((t) =>
        rowFromRecord([...HEADERS.serviceTypes], { id: t.id, label: t.label, color: t.color, default_slots: joinSlots(t.defaultSlots) }),
      ),
    );
  }
  if (created.includes(TABS.songImport)) {
    try {
      // Imported lazily: both modules depend on this one.
      const [{ setupSongImportTab }, { getKeyOptions }] = await Promise.all([import("./songs"), import("./cache")]);
      await setupSongImportTab(await getKeyOptions());
    } catch (err) {
      console.warn("[songs] couldn't add the Key dropdown to the Song Import tab:", err instanceof Error ? err.message : err);
    }
  }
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
