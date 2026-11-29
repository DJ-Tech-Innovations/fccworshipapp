"use client";

import { useRoles } from "@/components/app/session-context";
import type { Role } from "@/lib/constants";
import { ROLE_TONE } from "@/lib/role-style";
import { cn } from "@/lib/utils";

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const def = useRoles().find((r) => r.id === role);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        ROLE_TONE[def?.color ?? "slate"],
        className,
      )}
    >
      {def?.label ?? role.replace(/_/g, " ")}
    </span>
  );
}
