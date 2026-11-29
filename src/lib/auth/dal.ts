import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "../constants";
import { getRoles, getUsers } from "../db";
import { can, ForbiddenError, type Permission, permissionsFor, UnauthorizedError } from "./permissions";
import { readSession } from "./session";

export interface SessionUser {
  id: string;
  name: string;
  role: Role;
  /** Resolved from the role's definition in the "Roles" tab. */
  permissions: Permission[];
}

/**
 * The signed-in user, re-validated against "Users" (cached ~60s) so that a
 * deactivated user or a role change takes effect without waiting for the
 * cookie to expire. Deduplicated per request.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const [users, roles] = await Promise.all([getUsers(undefined, true), getRoles()]);
  const user = users.find((u) => u.id === session.uid);
  if (!user || !user.active) return null;
  return { id: user.id, name: user.name, role: user.role, permissions: permissionsFor(user.role, roles) };
});

/** For pages/layouts: redirects to /login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For Server Actions and Route Handlers: throws instead of redirecting. */
export async function authorize(permission?: Permission): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  if (permission && !can(user, permission)) throw new ForbiddenError();
  return user;
}
