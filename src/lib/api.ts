import "server-only";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { toActionError } from "./action-result";
import { authorize, type SessionUser } from "./auth/dal";
import type { Permission } from "./auth/permissions";

const STATUS: Record<string, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  error: 500,
};

/** Wraps a Route Handler with auth, permission checks and safe error JSON. */
export function withUser<Ctx = unknown>(handler: (user: SessionUser, req: Request, ctx: Ctx) => Promise<unknown>, permission?: Permission) {
  return async (req: Request, ctx: Ctx) => {
    try {
      const user = await authorize(permission);
      const body = await handler(user, req, ctx);
      return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
    } catch (err) {
      unstable_rethrow(err);
      const res = toActionError(err);
      if (res.ok) return NextResponse.json(null);
      return NextResponse.json({ error: res.error, code: res.code }, { status: STATUS[res.code] ?? 500 });
    }
  };
}
