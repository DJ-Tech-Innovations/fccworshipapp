"use client";

import type { QueryClient } from "@tanstack/react-query";
import { setEventStatusAction, saveLineupAction, setSlidesReadyAction } from "@/app/actions/lineup";
import { saveSongAction, setAvailabilityAction } from "@/app/actions/team";
import type { ActionResult } from "../action-result";
import type { Role } from "../constants";
import { can } from "../auth/permissions";
import type { OutboxItem } from "./ops";
import { getSnapshot, markSynced, project, readBase, setOutbox, setSyncing, writeBase } from "./store";
import type { EventsData } from "./ops";

/**
 * The Sync button: send this device's changes to the sheet, then download the
 * latest lineups, songs and availability. This is the ONLY time the app talks
 * to the server for lineup data.
 */

export interface SyncResult {
  sent: number;
  failed: number;
  downloaded: boolean;
  error: string | null;
}

class SyncAbort extends Error {}

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  } catch {
    throw new SyncAbort("Couldn't reach the server. Check your internet connection.");
  }
  if (res.status === 401) throw new SyncAbort("Your session ended. Please sign in again.");
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new SyncAbort(body?.error ?? `Download failed (${res.status}).`);
  }
  return res.json() as Promise<T>;
}

async function send(item: OutboxItem): Promise<ActionResult<unknown>> {
  const { op } = item;
  switch (op.kind) {
    case "lineup":
      return saveLineupAction({
        eventId: op.eventId,
        slots: op.slots,
        worshipLeader: op.leader,
        publish: op.publish,
      });
    case "status":
      return setEventStatusAction({ eventId: op.eventId, status: op.status });
    case "availability":
      return setAvailabilityAction({ eventId: op.eventId, status: op.status, note: op.note });
    case "slides":
      return setSlidesReadyAction({ slotId: op.slotId, ready: op.ready });
    case "song":
      return saveSongAction(op.song);
  }
}

/** Pre-loads the main pages into the service worker so they open offline. */
function warmPages(role: Role) {
  const controller = typeof navigator !== "undefined" ? navigator.serviceWorker?.controller : null;
  const events = readBase<EventsData>("events");
  if (!controller || !events) return;
  const upcoming = events.events.filter((e) => e.date >= events.today).slice(0, 16);
  const recent = events.events.filter((e) => e.date < events.today).slice(-4);
  const urls = ["/", "/lineups", "/availability", "/songs", "/profile", ...[...upcoming, ...recent].map((e) => `/events/${e.id}`)];
  if (can(role, "lineup:edit")) urls.push(...upcoming.slice(0, 8).map((e) => `/events/${e.id}/edit`));
  controller.postMessage({ type: "PW_WARM", urls });
}

let running: Promise<SyncResult> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * After a change is saved on the phone: if there's internet, sync about a
 * second later (quick edits in a row go up together). Offline, the change
 * simply waits; it goes up automatically when the connection returns.
 */
export function syncSoon(qc: QueryClient, role: Role, onFailed?: (r: SyncResult) => void) {
  if (typeof navigator === "undefined" || !navigator.onLine) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    const r = await runSync(qc, role);
    if (r.error || r.failed > 0) onFailed?.(r);
  }, 1200);
}

/** Wording for "saved" messages: offline edits wait for the connection. */
export function savedNote(): string {
  return typeof navigator !== "undefined" && !navigator.onLine ? " — saved on this phone, it'll sync when you're back online" : "";
}

export function runSync(qc: QueryClient, role: Role): Promise<SyncResult> {
  if (running) return running;
  running = (async () => {
    setSyncing(true, null);
    let sent = 0;
    let failed = 0;
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine)
        throw new SyncAbort("You're offline. Your changes are safe on this phone and will sync when you're back online.");

      // 1) Send queued changes, oldest first. Stop on network trouble; keep anything that fails.
      for (const item of [...getSnapshot().outbox]) {
        if (item.error) {
          failed++;
          continue;
        }
        let res: ActionResult<unknown>;
        try {
          res = await send(item);
        } catch {
          throw new SyncAbort("Couldn't reach the server. Your changes are still saved on this phone.");
        }
        const current = getSnapshot().outbox;
        if (res.ok) {
          sent++;
          setOutbox(
            current.filter((i) => i.id !== item.id),
            qc,
          );
        } else if (res.code === "unauthorized") {
          throw new SyncAbort("Your session ended. Please sign in again — your changes are still saved on this phone.");
        } else {
          failed++;
          setOutbox(
            current.map((i) => (i.id === item.id ? { ...i, error: { code: res.code, message: res.error } } : i)),
            qc,
          );
        }
      }

      // 2) Download the latest from the sheet (forcing the server past its short cache).
      await fetch("/api/refresh", { method: "POST" }).catch(() => null);
      const [events, songs, availability, keys] = await Promise.all([
        getJson<EventsData>("/api/events"),
        getJson("/api/songs"),
        getJson("/api/availability"),
        getJson("/api/keys"),
      ]);
      writeBase("events", events);
      writeBase("songs", songs);
      writeBase("availability", availability);
      writeBase("keys", keys);
      markSynced(qc);
      warmPages(role);
      setSyncing(false, null);
      return { sent, failed, downloaded: true, error: null };
    } catch (err) {
      const message = err instanceof SyncAbort ? err.message : "Sync didn't finish. Please try again.";
      project(qc);
      setSyncing(false, message);
      return { sent, failed, downloaded: false, error: message };
    } finally {
      running = null;
    }
  })();
  return running;
}
