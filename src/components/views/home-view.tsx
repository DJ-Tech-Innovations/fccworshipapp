"use client";

import { CalendarPlus, ChevronRight, Mic, Mic2, Music2 } from "lucide-react";
import Link from "next/link";
import { EmptyState, LinkButton } from "@/components/app/bits";
import { EventTypeBadge } from "@/components/event-type-badge";
import { useSessionUser, useCan } from "@/components/app/session-context";
import { EventCard } from "@/components/lineup/event-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useEvents } from "@/hooks/queries";
import { upcomingEvents } from "@/lib/queries";
import { formatLongDate, relativeDayLabel } from "@/lib/time";
import type { EventWithSlots } from "@/lib/db/types";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Manila" }).format(new Date()));
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function NextServiceHero({ event, today }: { event: EventWithSlots; today: string }) {
  const rel = relativeDayLabel(event.date, today);
  return (
    <section
      aria-labelledby="next-service"
      className="relative overflow-hidden rounded-3xl bg-navy p-5 text-white shadow-lg sm:p-6 lg:p-8 dark:ring-1 dark:ring-gold/20"
    >
      <div aria-hidden className="absolute -top-16 -right-16 size-56 rounded-full bg-gold/15 blur-2xl" />
      <div className="relative lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-8">
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold text-gold-foreground">
              Next service{rel ? ` · ${rel}` : ""}
            </span>
            <EventTypeBadge type={event.eventType} className="bg-white/15 text-white" />
            {event.status === "draft" && <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">Draft</span>}
          </div>
          <h2 id="next-service" className="mt-3 text-2xl font-bold text-balance sm:text-3xl">
            {event.title}
          </h2>
          <p className="text-white/80">{formatLongDate(event.date, true)}</p>
          <p className="mt-2 flex items-center gap-2 text-white/90">
            <Mic2 className="size-4 text-gold" aria-hidden />
            {event.worshipLeader ? (
              <span>
                Worship Leader: <strong>{event.worshipLeader}</strong>
              </span>
            ) : (
              "Worship leader to be announced"
            )}
          </p>

          <Link
            href={`/events/${event.id}`}
            className="mt-6 hidden min-h-12 items-center gap-2 self-start rounded-2xl bg-white px-5 font-semibold text-navy transition hover:bg-cream active:scale-[0.98] lg:inline-flex"
          >
            Open lineup <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>

        <ol className="mt-5 grid content-start gap-2 sm:grid-cols-2 lg:mt-0 lg:grid-cols-1 xl:grid-cols-2">
          {event.slots.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-white/8 px-3 py-2.5 ring-1 ring-white/10">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-wide text-gold uppercase">{s.slot}</p>
                <p className={s.song_title ? "truncate font-semibold" : "text-white/60 italic"}>{s.song_title || "No song yet"}</p>
                {s.song_leader && (
                  <p className="flex items-center gap-1 truncate text-xs text-white/75">
                    <Mic className="size-3" aria-hidden /> {s.song_leader}
                  </p>
                )}
              </div>
              {s.key && <span className="rounded-lg bg-gold px-2 py-0.5 font-mono text-sm font-bold text-gold-foreground">{s.key}</span>}
            </li>
          ))}
        </ol>

        <Link
          href={`/events/${event.id}`}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 font-semibold text-navy transition hover:bg-cream active:scale-[0.98] sm:inline-flex sm:w-auto lg:hidden"
        >
          Open lineup <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

export function HomeView() {
  const user = useSessionUser();
  const canCreate = useCan("event:create");
  const { data, isPending, isError, error } = useEvents();

  const firstName = user.name.split(" ")[0];
  const upcoming = data ? upcomingEvents(data.events, data.today) : [];
  const [next, ...rest] = upcoming;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground">{greeting()},</p>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{firstName} 👋</h1>
      </div>

      {isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-80 w-full rounded-3xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : isError && !data ? (
        <EmptyState icon={Music2} title="Couldn't load lineups">
          {error.message}. Check your connection and pull down to try again.
        </EmptyState>
      ) : !next ? (
        <EmptyState
          icon={Music2}
          title="No upcoming services"
          action={
            canCreate ? (
              <LinkButton href="/events/new">
                <CalendarPlus className="size-4" aria-hidden /> Add services
              </LinkButton>
            ) : undefined
          }
        >
          {canCreate ? "Add the next set of services to get started." : "Check back soon — your worship leader will add the next lineup."}
        </EmptyState>
      ) : (
        <>
          <NextServiceHero event={next} today={data.today} />
          {rest.length > 0 && (
            <section aria-labelledby="upcoming">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="upcoming" className="text-lg font-semibold">
                  Coming up
                </h2>
                <Link href="/lineups" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-gold-text">
                  See all
                </Link>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {rest.slice(0, 6).map((e) => (
                  <EventCard key={e.id} event={e} today={data.today} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
