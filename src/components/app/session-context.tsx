"use client";

import { createContext, type ReactNode, useContext } from "react";
import { can, type Permission, type RoleDef } from "@/lib/auth/permissions";
import type { Role } from "@/lib/constants";
import type { ServiceType } from "@/lib/service-types";

export interface ClientUser {
  id: string;
  name: string;
  role: Role;
  permissions: Permission[];
}

const SessionContext = createContext<{ user: ClientUser; roles: RoleDef[]; serviceTypes: ServiceType[] } | null>(null);

export function SessionProvider({
  user,
  roles,
  serviceTypes,
  children,
}: {
  user: ClientUser;
  roles: RoleDef[];
  serviceTypes: ServiceType[];
  children: ReactNode;
}) {
  return <SessionContext value={{ user, roles, serviceTypes }}>{children}</SessionContext>;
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

/** Service types (built-in + added by admins) with their colours and default slots. */
export function useServiceTypes(): ServiceType[] {
  return useSessionContext().serviceTypes;
}

/** UI-only permission check; the server enforces the same rules. */
export function useCan(permission: Permission): boolean {
  return can(useSessionUser(), permission);
}
