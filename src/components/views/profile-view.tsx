"use client";

import { CalendarPlus, ChevronRight, LogOut, Monitor, Moon, Music4, Shield, Sun } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useSyncExternalStore, useTransition } from "react";

const noopSubscribe = () => () => {};
import { logout } from "@/app/actions/auth";
import { removePushSubscriptionAction } from "@/app/actions/push";
import { RemindersCard } from "@/components/app/reminders-card";
import { unsubscribe } from "@/lib/push-client";
import { PageHeader, Panel } from "@/components/app/bits";
import { useCan, useSessionUser } from "@/components/app/session-context";
import { RoleBadge } from "@/components/role-badge";
import { clearLocal } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

async function clearOfflineData() {
  // Stop this phone's reminders, so a shared phone doesn't keep getting them.
  try {
    const endpoint = await unsubscribe();
    if (endpoint && navigator.onLine) await removePushSubscriptionAction({ endpoint });
  } catch {
    // Signing out must never fail over reminders.
  }
  clearLocal();
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Nothing cached or storage blocked.
  }
}

function ThemePicker() {
  const { theme, setTheme } = useTheme();
  // false during SSR, true on the client — avoids a theme hydration mismatch.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const options = [
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
    { value: "system", label: "Auto", Icon: Monitor },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {options.map(({ value, label, Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(value)}
            className={cn(
              "flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold",
              active && "border-gold bg-cream text-cream-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        );
      })}
    </div>
  );
}

export function ProfileView() {
  const user = useSessionUser();
  const canCreate = useCan("event:create");
  const isAdmin = useCan("users:manage");
  const [pending, start] = useTransition();

  const links = [
    { href: "/songs", label: "Song history & library", Icon: Music4, show: true },
    { href: "/events/new", label: "Create services", Icon: CalendarPlus, show: canCreate },
    { href: "/admin", label: "Admin: team & songs", Icon: Shield, show: isAdmin },
  ].filter((l) => l.show);

  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader title="Profile" />
      <Panel className="flex items-center gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-navy text-xl font-bold text-gold">
          {user.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{user.name}</p>
          <RoleBadge role={user.role} />
        </div>
      </Panel>

      <Panel>
        <ul className="-my-1 divide-y">
          {links.map(({ href, label, Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-12 items-center gap-3 py-1 font-medium">
                <Icon className="size-5 text-gold-text" aria-hidden />
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <RemindersCard />

      <Panel>
        <h2 className="mb-3 font-semibold">Appearance</h2>
        <ThemePicker />
      </Panel>

      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await clearOfflineData();
            await logout();
          })
        }
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-destructive/10 font-semibold text-destructive hover:bg-destructive/15"
      >
        <LogOut className="size-4" aria-hidden /> Sign out
      </button>
      <p className="text-center text-xs text-muted-foreground">
        Signing out also clears lineups saved for offline use and turns off reminders on this device.
      </p>
    </div>
  );
}
