"use client";

import { CalendarCheck, CalendarPlus, Home, ListMusic, Music4, Shield, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { RoleBadge } from "@/components/role-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_NAME } from "@/lib/constants";
import { can } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { OfflineBanner } from "./offline-banner";
import { useSessionUser } from "./session-context";
import { SyncBootstrap } from "@/components/sync/sync-bootstrap";
import { SyncButton } from "@/components/sync/sync-button";

const TABS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/lineups", label: "Lineups", Icon: ListMusic },
  { href: "/availability", label: "Availability", Icon: CalendarCheck },
  { href: "/profile", label: "Profile", Icon: UserRound },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const user = useSessionUser();
  const extra = [
    { href: "/songs", label: "Song history", Icon: Music4, show: true },
    { href: "/events/new", label: "New service", Icon: CalendarPlus, show: can(user, "event:create") },
    { href: "/admin", label: "Admin", Icon: Shield, show: can(user, "users:manage") },
  ].filter((x) => x.show);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-sidebar p-4 text-sidebar-foreground md:flex">
        <Link href="/" className="flex items-center gap-3 rounded-2xl px-2 py-2">
          <BrandMark />
          <span className="text-lg font-bold">{APP_NAME}</span>
        </Link>
        <nav className="mt-6 flex flex-1 flex-col gap-1" aria-label="Main">
          {[...TABS, ...extra].map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(pathname, href) ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition hover:bg-sidebar-accent",
                isActive(pathname, href) && "bg-sidebar-accent text-sidebar-accent-foreground shadow-inner ring-1 ring-sidebar-primary/40",
              )}
            >
              <Icon className={cn("size-5", isActive(pathname, href) && "text-sidebar-primary")} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <div className="rounded-2xl bg-sidebar-accent/60 p-3">
          <p className="truncate font-semibold">{user.name}</p>
          <RoleBadge role={user.role} className="mt-1" />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="pt-safe sticky top-0 z-30 flex items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md md:hidden">
          <div className="flex h-14 flex-1 items-center gap-2.5">
            <BrandMark className="size-8 rounded-xl" />
            <span className="font-bold">{APP_NAME}</span>
          </div>
          <SyncButton />
        </header>
        <div className="hidden items-center justify-end px-8 pt-5 md:flex">
          <SyncButton />
        </div>
        <OfflineBanner />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-28 md:px-8 md:pb-12">
          <SyncBootstrap>{children}</SyncBootstrap>
        </main>

        {/* Mobile bottom tab bar */}
        <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur-md md:hidden">
          <ul className="grid grid-cols-4">
            {TABS.map(({ href, label, Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground transition",
                      active && "text-primary",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-14 items-center justify-center rounded-full transition",
                        active && "bg-cream dark:bg-cream",
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr]">
      <aside className="hidden h-dvh bg-sidebar md:block" />
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-20 md:px-8">
        <Skeleton className="h-56 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    </div>
  );
}
