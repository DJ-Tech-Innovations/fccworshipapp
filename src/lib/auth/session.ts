import "server-only";
import { sealData, unsealData } from "iron-session";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Role } from "../constants";
import { serverEnv } from "../env";

export const SESSION_COOKIE = "pw_session";
/**
 * Once signed in, a device stays signed in. The cookie lasts a year and is
 * renewed on every Sync, so people who use the app keep their session until
 * they sign out or an admin deactivates them.
 */
const SESSION_TTL_S = 365 * 24 * 60 * 60;

export interface SessionData {
  uid: string;
  name: string;
  role: Role;
}

/** Reads and verifies the encrypted session cookie. */
export async function readSession(): Promise<SessionData | null> {
  // Checking the cookie's expiry reads the clock, so this must run per request.
  await connection();
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  try {
    const data = await unsealData<Partial<SessionData>>(value, {
      password: serverEnv().SESSION_PASSWORD,
      ttl: SESSION_TTL_S,
    });
    if (!data.uid || !data.role || !data.name) return null;
    return { uid: data.uid, name: data.name, role: data.role };
  } catch {
    return null;
  }
}

export async function writeSession(data: SessionData): Promise<void> {
  const sealed = await sealData(
    { uid: data.uid, name: data.name, role: data.role },
    { password: serverEnv().SESSION_PASSWORD, ttl: SESSION_TTL_S },
  );
  (await cookies()).set(SESSION_COOKIE, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
}

/** Renews the cookie's expiry (called on every Sync). */
export async function renewSession(user: SessionData): Promise<void> {
  await writeSession(user);
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
