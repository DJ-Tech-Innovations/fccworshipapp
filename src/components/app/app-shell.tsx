"use client";

import { CalendarCheck, CalendarPlus, Home, ListMusic, Music4, Shield, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { RoleBadge } from "@/components/role-badge";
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
    <div className="min-h-dvh md:grid md:grid-cols-[5rem_1fr] lg:grid-cols-[17rem_1fr]">
      {/* Sidebar: icon rail on tablets, full sidebar on desktops */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-sidebar px-3 py-4 text-sidebar-foreground md:flex lg:p-4">
        <Link href="/" className="flex items-center justify-center gap-3 rounded-2xl py-2 lg:justify-start lg:px-2" aria-label={APP_NAME}>
          <BrandMark />
          <span className="hidden text-lg font-bold lg:inline">{APP_NAME}</span>
        </Link>
        <nav className="mt-6 flex flex-1 flex-col gap-1" aria-label="Main">
          {[...TABS, ...extra].map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              title={label}
              aria-current={isActive(pathname, href) ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center justify-center gap-3 rounded-xl text-[15px] font-medium transition hover:bg-sidebar-accent lg:min-h-11 lg:justify-start lg:px-3",
                isActive(pathname, href) && "bg-sidebar-accent text-sidebar-accent-foreground shadow-inner ring-1 ring-sidebar-primary/40",
              )}
            >
              <Icon className={cn("size-5 shrink-0", isActive(pathname, href) && "text-sidebar-primary")} aria-hidden />
              <span className="sr-only lg:not-sr-only">{label}</span>
            </Link>
          ))}
        </nav>
        <div className="flex justify-center rounded-2xl lg:block lg:bg-sidebar-accent/60 lg:p-3" title={user.name}>
          <span
            className="flex size-10 items-center justify-center rounded-xl bg-sidebar-accent font-bold text-sidebar-primary lg:hidden"
            aria-hidden
          >
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="hidden lg:block">
            <p className="truncate font-semibold">{user.name}</p>
            <RoleBadge role={user.role} className="mt-1" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="pt-safe sticky top-0 z-30 flex items-center gap-3 border-b bg-background/85 px-safe backdrop-blur-md md:hidden">
          <div className="flex h-14 flex-1 items-center gap-2.5">
            <BrandMark className="size-8 rounded-xl" />
            <span className="font-bold">{APP_NAME}</span>
          </div>
          <SyncButton />
        </header>
        <div className="mx-auto hidden w-full max-w-5xl items-center justify-end px-6 pt-5 md:flex lg:px-8">
          <SyncButton />
        </div>
        <OfflineBanner />

        <main className="mx-auto w-full max-w-5xl flex-1 pt-4 px-safe pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-6 md:pb-12 lg:px-8">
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
