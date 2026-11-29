import { ChevronRight, type LucideIcon, Mic2, MonitorPlay, Music, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PERMISSION_LIST, type RoleDef } from "@/lib/auth/permissions";
import { getRoles } from "@/lib/db";
import { ROLE_TONE } from "@/lib/role-style";

export const metadata: Metadata = { title: "Sign in" };

const ICONS: Record<string, LucideIcon> = { worship_leader: Mic2, musician: Music, media: MonitorPlay };
const BLURBS: Record<string, string> = {
  worship_leader: "Plan and publish lineups",
  musician: "Keys, chords and links",
  media: "Lyrics and slides",
};

/** Built-in roles keep their blurb; new roles describe what they can do. */
function blurbFor(role: RoleDef): string {
  if (BLURBS[role.id]) return BLURBS[role.id];
  const labels = PERMISSION_LIST.filter((p) => role.permissions.includes(p.id) && p.id !== "availability:self").map((p) => p.label);
  return labels.length ? labels.slice(0, 2).join(" · ") : "View lineups and set availability";
}

async function RoleCards() {
  await connection();
  const roles = (await getRoles()).filter((r) => r.showOnLogin);
  return (
    <ul className="mt-5 space-y-3">
      {roles.map((role) => {
        const Icon = ICONS[role.id] ?? UsersRound;
        return (
          <li key={role.id}>
            <Link
              href={`/login/${role.id}`}
              className="group flex min-h-20 items-center gap-4 rounded-2xl border bg-background/60 p-4 transition hover:border-gold hover:bg-cream/60 active:scale-[0.99] dark:hover:bg-cream/30"
            >
              <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${ROLE_TONE[role.color]}`}>
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="flex-1">
                <span className="block text-lg font-semibold">{role.label}</span>
                <span className="block text-sm text-muted-foreground">{blurbFor(role)}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function RolePage() {
  return (
    <div className="rounded-3xl bg-card p-5 shadow-xl ring-1 ring-foreground/5 sm:p-6">
      <h2 className="text-center text-xl font-semibold">What is your role?</h2>
      <Suspense
        fallback={
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
        }
      >
        <RoleCards />
      </Suspense>
      <p className="mt-6 text-center">
        <Link
          href="/login/admin"
          className="inline-flex min-h-11 items-center px-3 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Admin sign in
        </Link>
      </p>
    </div>
  );
}
