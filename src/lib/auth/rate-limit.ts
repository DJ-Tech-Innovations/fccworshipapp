import "server-only";
import { getThrottle, putThrottle } from "../db";

/**
 * Two layers of login throttling:
 *  - per account, persisted in the hidden "LoginThrottle" tab so it holds
 *    across serverless instances: 5 failures in 15 min locks for 15 min;
 *  - per IP, in memory, to slow down sweeps across many accounts.
 */
const USER_MAX_FAILURES = 5;
const USER_WINDOW_MS = 15 * 60_000;
const USER_LOCK_MS = 15 * 60_000;

const IP_MAX_ATTEMPTS = 30;
const IP_WINDOW_MS = 15 * 60_000;
const ipHits = new Map<string, number[]>();

export function checkIp(ip: string, now = Date.now()): boolean {
  const recent = (ipHits.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 5000) {
    for (const [k, v] of ipHits) if (v.every((t) => now - t >= IP_WINDOW_MS)) ipHits.delete(k);
  }
  return recent.length <= IP_MAX_ATTEMPTS;
}

export async function accountLockedFor(userId: string, now = Date.now()): Promise<number> {
  const { state } = await getThrottle(`user:${userId}`);
  return state.lockedUntil > now ? state.lockedUntil - now : 0;
}

export async function recordFailure(userId: string, now = Date.now()): Promise<{ lockedMs: number; remaining: number }> {
  const key = `user:${userId}`;
  const { state, row } = await getThrottle(key);
  const inWindow = now - state.windowStart < USER_WINDOW_MS;
  const failures = (inWindow ? state.failures : 0) + 1;
  const windowStart = inWindow ? state.windowStart : now;
  const lockedUntil = failures >= USER_MAX_FAILURES ? now + USER_LOCK_MS : 0;
  await putThrottle(key, row, { failures: lockedUntil ? 0 : failures, windowStart: lockedUntil ? now : windowStart, lockedUntil });
  return { lockedMs: lockedUntil ? USER_LOCK_MS : 0, remaining: Math.max(0, USER_MAX_FAILURES - failures) };
}

export async function recordSuccess(userId: string): Promise<void> {
  const key = `user:${userId}`;
  const { state, row } = await getThrottle(key);
  if (row && (state.failures > 0 || state.lockedUntil > 0)) {
    await putThrottle(key, row, { failures: 0, windowStart: 0, lockedUntil: 0 });
  }
}
