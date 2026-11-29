"use client";

import { skipToken, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { useSessionUser } from "@/components/app/session-context";
import type { Role } from "@/lib/constants";
import type { Availability, EventWithSlots, Song } from "@/lib/db/types";
import type { Op } from "@/lib/offline/ops";
import { getServerSnapshot, getSnapshot, QK, queueChange, setOutbox, subscribe } from "@/lib/offline/store";
import { runSync, syncSoon } from "@/lib/offline/sync";
import { toast } from "sonner";
import { todayManila } from "@/lib/time";

export { QK };

/*
 * Offline-first data hooks. Screens only ever read what is stored on this
 * device; nothing here fetches on its own. New data arrives when the user taps
 * Sync (see lib/offline/sync.ts).
 */

/**
 * On-device data only exists in the browser. Until a component has finished
 * hydrating, report "no data yet" exactly like the server render did; the
 * store's server snapshot (loaded: false) is used during hydration, so the
 * first client render matches the HTML and the data appears right after.
 */
const loadedSnapshot = () => getSnapshot().loaded;
const notLoadedOnServer = () => false;

function useLocal<TData>(result: UseQueryResult<TData>): UseQueryResult<TData> {
  const loaded = useSyncExternalStore(subscribe, loadedSnapshot, notLoadedOnServer);
  if (loaded) return result;
  return { ...result, data: undefined, isPending: true, isSuccess: false, status: "pending" } as UseQueryResult<TData>;
}

export interface EventsResponse {
  events: EventWithSlots[];
  fetchedAt: number;
  today: string;
}

export function useEvents() {
  // "today" comes from this device's clock (Asia/Manila), not the last Sync,
  // so services turn "Done" on time even when nobody has synced lately.
  return useLocal(useQuery<EventsResponse>({ queryKey: QK.events, queryFn: skipToken, select: (d) => ({ ...d, today: todayManila() }) }));
}

export function useSongs() {
  return useLocal(useQuery<{ songs: Song[] }, Error, Song[]>({ queryKey: QK.songs, queryFn: skipToken, select: (d) => d.songs }));
}

export function useKeyOptions() {
  return useLocal(useQuery<{ keys: string[] }, Error, string[]>({ queryKey: QK.keys, queryFn: skipToken, select: (d) => d.keys }));
}

export interface TeamEntry {
  userId: string;
  name: string;
  role: Role;
  status: "available" | "maybe" | "unavailable" | "no_response";
  note: string;
}

export interface AvailabilityResponse {
  mine: Availability[];
  team: { users: { id: string; name: string; role: Role }[]; byEvent: Record<string, TeamEntry[]> } | null;
}

export function useAvailability() {
  return useLocal(useQuery<AvailabilityResponse>({ queryKey: QK.availability, queryFn: skipToken }));
}

/* ───────────────────── Admin (online-only screen) ───────────────────── */

export interface AdminUser {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  hasPin: boolean;
}

async function getAdminUsers(): Promise<{ users: AdminUser[] }> {
  const res = await fetch("/api/admin/users", { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Couldn't load the team. Check your internet connection.");
  }
  return res.json();
}

export function useAdminUsers() {
  return useQuery({ queryKey: QK.adminUsers, queryFn: getAdminUsers, select: (d) => d.users, retry: false });
}

/* ────────────────────────────── Sync ────────────────────────────── */

export function useSyncState() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Returns the function behind the Sync button. */
export function useSync() {
  const qc = useQueryClient();
  const user = useSessionUser();
  const canEdit = user.permissions.includes("lineup:edit");
  return useCallback(() => runSync(qc, canEdit), [qc, canEdit]);
}

/** Saves a change on this device; it reaches the sheet on the next Sync. */
export function useQueueChange() {
  const qc = useQueryClient();
  const user = useSessionUser();
  return useCallback(
    (op: Op, label: string) => {
      queueChange(qc, op, label);
      syncSoon(qc, user.permissions.includes("lineup:edit"), (r) =>
        toast.warning(r.error ?? `${r.failed} change${r.failed === 1 ? "" : "s"} couldn't be saved — tap the badge next to Sync to review`),
      );
    },
    [qc, user.permissions],
  );
}

export function useOutboxActions() {
  const qc = useQueryClient();
  return {
    discard: (id: string) =>
      setOutbox(
        getSnapshot().outbox.filter((i) => i.id !== id),
        qc,
      ),
    replace: (items: ReturnType<typeof getSnapshot>["outbox"]) => setOutbox(items, qc),
  };
}
