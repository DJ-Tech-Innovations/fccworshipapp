"use client";

import { createContext, type ReactNode, useContext } from "react";
import { can, type Permission, type RoleDef } from "@/lib/auth/permissions";
import type { Role } from "@/lib/constants";

export interface ClientUser {
  id: string;
  name: string;
  role: Role;
  permissions: Permission[];
}

const SessionContext = createContext<{ user: ClientUser; roles: RoleDef[] } | null>(null);

export function SessionProvider({ user, roles, children }: { user: ClientUser; roles: RoleDef[]; children: ReactNode }) {
  return <SessionContext value={{ user, roles }}>{children}</SessionContext>;
}

function useSessionContext() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionUser must be used inside SessionProvider");
  return ctx;
}

export function useSessionUser(): ClientUser {
  return useSessionContext().user;
}

/** Every role (built-in and admin-created), for badges and role pickers. */
export function useRoles(): RoleDef[] {
  return useSessionContext().roles;
}

/** UI-only permission check; the server enforces the same rules. */
export function useCan(permission: Permission): boolean {
  return can(useSessionUser(), permission);
}
