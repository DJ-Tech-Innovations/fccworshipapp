"use client";

import { useServiceTypes } from "@/components/app/session-context";
import { ROLE_TONE } from "@/lib/role-style";
import { findServiceType } from "@/lib/service-types";
import { cn } from "@/lib/utils";

/** A service type badge in the colour the admin chose for that type. */
export function EventTypeBadge({ type, className }: { type: string; className?: string }) {
  const def = findServiceType(useServiceTypes(), type);
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", ROLE_TONE[def?.color ?? "slate"], className)}>
      {type}
    </span>
  );
}
