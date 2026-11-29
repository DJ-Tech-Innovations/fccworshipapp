"use client";

import type { QueryClient } from "@tanstack/react-query";
import type { Song } from "../db/types";
import {
  applyToAvailability,
  applyToEvents,
  applyToSongs,
  type AvailabilityData,
  enqueue as enqueueOp,
  type EventsData,
  type Op,
  type OutboxItem,
} from "./ops";

/**
 * On-device data for offline use:
 *  - "base" snapshots: exactly what the sheet had at the last Sync;
 *  - the outbox: changes made on this device that haven't been synced.
 * What the screens show is base + outbox, recomputed whenever either changes.
 */

export const QK = {
  events: ["events"] as const,
  songs: ["songs"] as const,
  keys: ["keys"] as const,
  availability: ["availability"] as const,
  adminUsers: ["admin-users"] as const,
};

type BaseName = "events" | "songs" | "availability" | "keys";
const PREFIX = "pw:";
const OUTBOX_KEY = `${PREFIX}outbox`;
const META_KEY = `${PREFIX}sync-meta`;
const baseKey = (name: BaseName) => `${PREFIX}base:${name}`;

export interface SyncState {
  outbox: OutboxItem[];
  lastSyncedAt: number | null;
  syncing: boolean;
  /** True once local storage has been read on this page load. */
  loaded: boolean;
  /** True when a full download has ever completed on this device. */
  hasData: boolean;
  lastError: string | null;
}

let state: SyncState = { outbox: [], lastSyncedAt: null, syncing: false, loaded: false, hasData: false, lastError: null };
const SERVER_STATE: SyncState = state;
const listeners = new Set<() => void>();

function emit(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getSnapshot = () => state;
export const getServerSnapshot = () => SERVER_STATE;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the app keeps working for this session.
  }
}

export function readBase<T>(name: BaseName): T | null {
  return read<{ data: T }>(baseKey(name))?.data ?? null;
}

export function writeBase(name: BaseName, data: unknown) {
  write(baseKey(name), { at: Date.now(), data });
}

/** Changes the saved sheet snapshot directly (after an online-only admin action). */
export function patchBase<T>(name: BaseName, fn: (data: T) => T, qc: QueryClient) {
  const current = readBase<T>(name);
  if (current === null) return;
  writeBase(name, fn(current));
  project(qc);
}

/** Pushes base + outbox into the query cache so every screen updates. */
export function project(qc: QueryClient) {
  const events = readBase<EventsData>("events");
  const songs = readBase<{ songs: Song[] }>("songs");
  const availability = readBase<AvailabilityData>("availability");
  const keys = readBase<{ keys: string[] }>("keys");
  const updatedAt = state.lastSyncedAt ?? Date.now();
  if (events) qc.setQueryData(QK.events, applyToEvents(events, state.outbox), { updatedAt });
  if (songs) qc.setQueryData(QK.songs, { songs: applyToSongs(songs.songs, state.outbox) }, { updatedAt });
  if (availability) qc.setQueryData(QK.availability, applyToAvailability(availability, state.outbox), { updatedAt });
  if (keys) qc.setQueryData(QK.keys, keys, { updatedAt });
}

/** Reads everything saved on this device (once per page load). */
export function loadLocal(qc: QueryClient) {
  if (state.loaded) return;
  const meta = read<{ lastSyncedAt: number | null }>(META_KEY);
  emit({
    outbox: read<OutboxItem[]>(OUTBOX_KEY) ?? [],
    lastSyncedAt: meta?.lastSyncedAt ?? null,
    hasData: Boolean(readBase("events")),
    loaded: true,
  });
  project(qc);
}

export function setOutbox(items: OutboxItem[], qc: QueryClient) {
  write(OUTBOX_KEY, items);
  emit({ outbox: items });
  project(qc);
}

export function setSyncing(syncing: boolean, lastError: string | null = state.lastError) {
  emit({ syncing, lastError });
}

export function markSynced(qc: QueryClient) {
  const lastSyncedAt = Date.now();
  write(META_KEY, { lastSyncedAt });
  emit({ lastSyncedAt, hasData: true, lastError: null });
  project(qc);
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Saves a change on this device; it is sent to the sheet on the next Sync. */
export function queueChange(qc: QueryClient, op: Op, label: string) {
  setOutbox(enqueueOp(state.outbox, { id: newId(), op, label, createdAt: Date.now() }), qc);
}

/** Wipes everything this app stored on the device (used on sign out). */
export function clearLocal() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    // Storage blocked.
  }
  emit({ outbox: [], lastSyncedAt: null, hasData: false, lastError: null });
}
