import { ChevronRight, Mic2, Music, MonitorPlay } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sign in" };

const ROLES = [
  {
    slug: "worship_leader",
    label: "Worship Leader",
    blurb: "Plan and publish lineups",
    Icon: Mic2,
    tone: "bg-role-wl text-role-wl-foreground",
  },
  {
    slug: "musician",
    label: "Musician",
    blurb: "Keys, chords and links",
    Icon: Music,
    tone: "bg-role-musician text-role-musician-foreground",
  },
  { slug: "media", label: "Media", blurb: "Lyrics and slides", Icon: MonitorPlay, tone: "bg-role-media text-role-media-foreground" },
] as const;

export default function RolePage() {
  return (
    <div className="rounded-3xl bg-card p-5 shadow-xl ring-1 ring-foreground/5 sm:p-6">
      <h2 className="text-center text-xl font-semibold">What is your role?</h2>
      <ul className="mt-5 space-y-3">
        {ROLES.map(({ slug, label, blurb, Icon, tone }) => (
          <li key={slug}>
            <Link
              href={`/login/${slug}`}
              className="group flex min-h-20 items-center gap-4 rounded-2xl border bg-background/60 p-4 transition hover:border-gold hover:bg-cream/60 active:scale-[0.99] dark:hover:bg-cream/30"
            >
              <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="flex-1">
                <span className="block text-lg font-semibold">{label}</span>
                <span className="block text-sm text-muted-foreground">{blurb}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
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
