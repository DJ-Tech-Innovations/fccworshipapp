import { getKeyOptions, importSongsFromTab, refreshAll, syncSongLibrary } from "@/lib/db";
import { withUser } from "@/lib/api";
import { can } from "@/lib/auth/permissions";
import { renewSession } from "@/lib/auth/session";

// At most one forced refresh per 10s per server instance, to protect Sheets quota.
let lastRefresh = 0;
// Rows waiting in the "Song Import" tab are imported on Sync (checked at most every 30s).
let lastTabImport = 0;
const TAB_IMPORT_MS = 30_000;
// Song library upkeep (add lineup songs missing from the library, clear "#REF!") at most every 5 minutes.
let lastLibrarySync = 0;
const LIBRARY_SYNC_MS = 5 * 60_000;

export const POST = withUser(async (user) => {
  // Each Sync keeps this device signed in for another year.
  await renewSession({ uid: user.id, name: user.name, role: user.role });
  const now = Date.now();
  // Both run before the refresh, so this Sync already downloads the updated library.
  if (can(user, "songs:edit") && now - lastTabImport > TAB_IMPORT_MS) {
    lastTabImport = now;
    try {
      const imported = await importSongsFromTab({ updateExisting: true, keyOptions: await getKeyOptions() });
      if (imported.pending) {
        console.info("[songs] Song Import tab:", { created: imported.created, updated: imported.updated, skipped: imported.remaining });
      }
    } catch (err) {
      lastTabImport = 0;
      console.warn("[songs] Song Import tab import failed:", err instanceof Error ? err.message : err);
    }
  }
  if (can(user, "songs:edit") && now - lastLibrarySync > LIBRARY_SYNC_MS) {
    lastLibrarySync = now;
    try {
      const r = await syncSongLibrary();
      if (r.added || r.cleaned || r.removed) console.info("[songs] library synced:", r);
    } catch (err) {
      // Never block a Sync over library upkeep; it is retried on a later Sync.
      lastLibrarySync = 0;
      console.warn("[songs] library sync failed:", err instanceof Error ? err.message : err);
    }
  }
  if (now - lastRefresh > 10_000) {
    lastRefresh = now;
    refreshAll();
    return { refreshed: true };
  }
  return { refreshed: false };
});
