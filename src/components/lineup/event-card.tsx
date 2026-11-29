import { ChevronRight, Mic2 } from "lucide-react";
import Link from "next/link";
import { DoneBadge, KeyBadge, StatusBadge } from "@/components/app/bits";
import { EventTypeBadge } from "@/components/event-type-badge";
import { isDone } from "@/lib/queries";
import type { EventWithSlots } from "@/lib/db/types";
import { MONTH_NAMES } from "@/lib/constants";
import { parseIsoDate, relativeDayLabel } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function DateTile({ date, className }: { date: string; className?: string }) {
  const { month, day, year } = parseIsoDate(date);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (
    <div className={cn("flex w-14 shrink-0 flex-col items-center rounded-2xl bg-cream py-2 text-cream-foreground", className)}>
      <span className="text-[11px] font-bold tracking-wider uppercase">{MONTH_NAMES[month - 1].slice(0, 3)}</span>
      <span className="text-2xl leading-none font-bold">{day}</span>
      <span className="text-[11px] font-medium">{WEEKDAY[dow]}</span>
    </div>
  );
}

export function EventCard({ event, today, showSongs = false }: { event: EventWithSlots; today: string; showSongs?: boolean }) {
  const filled = event.slots.filter((s) => s.song_title).length;
  const rel = relativeDayLabel(event.date, today);
  const done = isDone(event, today);
  return (
    <Link
      href={`/events/${event.id}`}
      className={cn(
        "group flex gap-4 rounded-2xl p-4 shadow-sm ring-1 transition hover:shadow-md active:scale-[0.995]",
        done ? "bg-muted/60 ring-success/20 hover:ring-success/40" : "bg-card ring-foreground/5 hover:ring-gold/50",
      )}
    >
      <DateTile date={event.date} className={done ? "bg-success/12 text-success" : undefined} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <EventTypeBadge type={event.eventType} />
          {done ? <DoneBadge /> : <StatusBadge status={event.status} />}
          {rel && <span className="text-xs font-semibold text-gold-text">{rel}</span>}
        </div>
        <p className="mt-1 truncate text-base font-semibold">{event.title}</p>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Mic2 className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{event.worshipLeader || "Worship leader TBA"}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0">
            {filled}/{event.slots.length || 6} songs
          </span>
        </p>
        {showSongs && filled > 0 && (
          <ul className="mt-2 space-y-1">
            {event.slots
              .filter((s) => s.song_title)
              .map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-sm">
                  <KeyBadge value={s.key} className="min-w-8 text-xs" />
                  <span className="truncate">{s.song_title}</span>
                </li>
              ))}
          </ul>
        )}
      </div>
      <ChevronRight className="size-5 self-center text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
