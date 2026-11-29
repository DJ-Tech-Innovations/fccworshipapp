"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { type ActionResult, fail, toActionError } from "@/lib/action-result";
import { accountLockedFor, checkIp, recordFailure, recordSuccess } from "@/lib/auth/rate-limit";
import { clearSession, writeSession } from "@/lib/auth/session";
import { getUserWithHash } from "@/lib/db";
import { loginSchema } from "@/lib/validation";

// Compared against when the account doesn't exist, so timing doesn't reveal it.
let dummyHash: string | null = null;
function getDummyHash(): string {
  dummyHash ??= bcrypt.hashSync("not-a-real-pin", 10);
  return dummyHash;
}

function minutes(ms: number) {
  return Math.max(1, Math.ceil(ms / 60_000));
}

export async function login(input: { userId: string; secret: string }): Promise<ActionResult<never>> {
  let destination: string | null = null;
  try {
    const { userId, secret } = loginSchema.parse(input);
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
    if (!checkIp(ip)) return fail("Too many attempts. Please wait a few minutes.", "rate_limited");

    const locked = await accountLockedFor(userId);
    if (locked > 0) return fail(`Too many wrong PINs. Try again in ${minutes(locked)} min.`, "rate_limited");

    const user = await getUserWithHash(userId);
    const valid = await bcrypt.compare(secret, user?.pinHash || getDummyHash());
    if (!user || !user.active || !user.pinHash || !valid) {
      if (user) {
        const { lockedMs, remaining } = await recordFailure(user.id);
        if (lockedMs) return fail(`Too many wrong PINs. Try again in ${minutes(lockedMs)} min.`, "rate_limited");
        return fail(`That PIN isn't right. ${remaining} ${remaining === 1 ? "try" : "tries"} left.`, "invalid");
      }
      return fail("That PIN isn't right.", "invalid");
    }

    await recordSuccess(user.id);
    await writeSession({ uid: user.id, name: user.name, role: user.role });
    destination = "/";
  } catch (err) {
    return toActionError(err);
  }
  redirect(destination);
}

export async function logout(): Promise<void> {
  await clearSession();
  redirect("/login");
}
