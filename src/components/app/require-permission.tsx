"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import type { Permission } from "@/lib/auth/permissions";
import { useCan } from "./session-context";

/**
 * Hides a screen from roles that can't use it and sends them elsewhere. This
 * is only for navigation — every action behind these screens is checked again
 * on the server. Runs in the browser so switching tabs stays instant.
 */
export function RequirePermission({
  permission,
  redirectTo,
  children,
}: {
  permission: Permission;
  redirectTo: string;
  children: ReactNode;
}) {
  const allowed = useCan(permission);
  const router = useRouter();
  useEffect(() => {
    if (!allowed) router.replace(redirectTo);
  }, [allowed, redirectTo, router]);
  return allowed ? children : null;
}
