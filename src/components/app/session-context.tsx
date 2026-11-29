"use client";

import { createContext, type ReactNode, useContext } from "react";
import { can, type Permission } from "@/lib/auth/permissions";
import type { Role } from "@/lib/constants";

export interface ClientUser {
  id: string;
  name: string;
  role: Role;
}

const SessionContext = createContext<ClientUser | null>(null);

export function SessionProvider({ user, children }: { user: ClientUser; children: ReactNode }) {
  return <SessionContext value={user}>{children}</SessionContext>;
}

export function useSessionUser(): ClientUser {
  const user = useContext(SessionContext);
  if (!user) throw new Error("useSessionUser must be used inside SessionProvider");
  return user;
}

/** UI-only permission check; the server enforces the same rules. */
export function useCan(permission: Permission): boolean {
  return can(useSessionUser().role, permission);
}
