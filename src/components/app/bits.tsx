import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { EventStatus, EventType } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

const TYPE_STYLES: Record<EventType, string> = {
  "Sunday Service": "bg-secondary text-secondary-foreground",
  "Sambang Gabi": "bg-cream text-cream-foreground",
  Special: "bg-role-media text-role-media-foreground",
};

export function EventTypeBadge({ type, className }: { type: EventType; className?: string }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", TYPE_STYLES[type], className)}>{type}</span>;
}

export function StatusBadge({ status }: { status: EventStatus }) {
  return status === "published" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-semibold text-success">
      <span className="size-1.5 rounded-full bg-success" aria-hidden /> Published
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
      <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden /> Draft
    </span>
  );
}

export function DoneBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-bold text-success ring-1 ring-success/25",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
      Done
    </span>
  );
}

export function KeyBadge({ value, className }: { value: string; className?: string }) {
  if (!value) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-9 items-center justify-center rounded-lg bg-navy px-2 py-0.5 font-mono text-sm font-bold text-gold dark:bg-secondary",
        className,
      )}
      aria-label={`Key ${value}`}
    >
      {value}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed bg-card/60 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-cream-foreground">
        <Icon className="size-7" aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      {children && <div className="mt-1 max-w-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LinkButton({
  href,
  children,
  variant = "primary",
  className,
  external,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "gold";
  className?: string;
  external?: boolean;
}) {
  const styles = {
    primary: "bg-primary text-primary-foreground hover:bg-primary/90",
    secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
    ghost: "hover:bg-muted",
    gold: "bg-gold text-gold-foreground hover:bg-gold/90",
  }[variant];
  const cls = cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98]",
    styles,
    className,
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5 md:p-5", className)} {...props} />;
}
