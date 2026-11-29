import { cn } from "@/lib/utils";
import type { Role } from "@/lib/constants";
import { ROLE_LABELS } from "@/lib/constants";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-2xl bg-navy text-gold shadow-sm ring-1 ring-gold/40",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[60%]"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 18V5l11-2v13" />
        <circle cx="6" cy="18" r="3" fill="currentColor" />
        <circle cx="17" cy="16" r="3" fill="currentColor" />
      </svg>
    </span>
  );
}

const ROLE_STYLES: Record<Role, string> = {
  worship_leader: "bg-role-wl text-role-wl-foreground",
  musician: "bg-role-musician text-role-musician-foreground",
  media: "bg-role-media text-role-media-foreground",
  admin: "bg-secondary text-secondary-foreground",
};

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", ROLE_STYLES[role], className)}>
      {ROLE_LABELS[role]}
    </span>
  );
}
