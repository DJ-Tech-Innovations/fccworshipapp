import { refreshAll } from "@/lib/db";
import { withUser } from "@/lib/api";
import { renewSession } from "@/lib/auth/session";

// At most one forced refresh per 10s per server instance, to protect Sheets quota.
let lastRefresh = 0;

export const POST = withUser(async (user) => {
  // Each Sync keeps this device signed in for another year.
  await renewSession({ uid: user.id, name: user.name, role: user.role });
  const now = Date.now();
  if (now - lastRefresh > 10_000) {
    lastRefresh = now;
    refreshAll();
    return { refreshed: true };
  }
  return { refreshed: false };
});
