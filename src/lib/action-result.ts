import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { ForbiddenError, UnauthorizedError } from "./auth/permissions";
import { ConflictError, NotFoundError, StructureError } from "./db/types";

export type ActionErrorCode = "invalid" | "conflict" | "forbidden" | "unauthorized" | "not_found" | "rate_limited" | "error";

export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error: string; code: ActionErrorCode; fieldErrors?: Record<string, string> };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(error: string, code: ActionErrorCode = "error"): ActionResult<never> {
  return { ok: false, error, code };
}

/** Maps thrown errors to a safe, user-facing result. Never leaks internals. */
export function toActionError(err: unknown): ActionResult<never> {
  if (err instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const i of err.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: err.issues[0]?.message ?? "Please check your input.", code: "invalid", fieldErrors };
  }
  if (err instanceof ConflictError) return fail(err.message, "conflict");
  if (err instanceof ForbiddenError) return fail(err.message, "forbidden");
  if (err instanceof UnauthorizedError) return fail(err.message, "unauthorized");
  if (err instanceof NotFoundError) return fail(err.message, "not_found");
  // Connection/script problems carry a message that says what to fix.
  if (err instanceof Error && err.name === "SheetsConnectionError") {
    console.error("[sheets]", err.message);
    return fail(err.message);
  }
  if (err instanceof StructureError) {
    console.error("[sheet-structure]", err.message);
    return fail("The spreadsheet layout changed unexpectedly. Ask the Worship Director to check the sheet, then try again.");
  }
  console.error("[action]", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
  return fail("Something went wrong. Please try again.");
}

export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (err) {
    unstable_rethrow(err);
    return toActionError(err);
  }
}
