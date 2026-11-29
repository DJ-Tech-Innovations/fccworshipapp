import { refreshAll, syncSongLibrary } from "@/lib/db";
import { withUser } from "@/lib/api";
import { can } from "@/lib/auth/permissions";
import { renewSession } from "@/lib/auth/session";

// At most one forced refresh per 10s per server instance, to protect Sheets quota.
let lastRefresh = 0;
// Song library upkeep (add lineup songs, clear "#REF!") at most every 5 minutes.
let lastLibrarySync = 0;
const LIBRARY_SYNC_MS = 5 * 60_000;

export const POST = withUser(async (user) => {
  // Each Sync keeps this device signed in for another year.
  await renewSession({ uid: user.id, name: user.name, role: user.role });
  const now = Date.now();
  if (can(user, "songs:edit") && now - lastLibrarySync > LIBRARY_SYNC_MS) {
    lastLibrarySync = now;
    try {
      // Before the refresh, so this Sync already downloads the clean library.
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
