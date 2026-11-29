"use client";

import { CalendarCheck, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AvailabilityPicker } from "@/components/availability/availability-picker";
import { TeamSummary } from "@/components/availability/team-summary";
import { EmptyState, PageHeader } from "@/components/app/bits";
import { EventTypeBadge } from "@/components/event-type-badge";
import { useCan, useSessionUser } from "@/components/app/session-context";
import { DateTile } from "@/components/lineup/event-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAvailability, useEvents } from "@/hooks/queries";
import { upcomingEvents } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function AvailabilityView() {
  const user = useSessionUser();
  const canSummary = useCan("availability:summary");
  const { data, isPending } = useEvents();
  const { data: availability } = useAvailability();
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(12);

  const upcoming = data ? upcomingEvents(data.events, data.today) : [];
  const answered = new Map((availability?.mine ?? []).map((a) => [a.eventId, a.status]));
  const pendingCount = upcoming.slice(0, limit).filter((e) => !answered.has(e.id)).length;

  return (
    <div>
      <PageHeader
        title="Availability"
        subtitle={
          pendingCount
            ? `${pendingCount} upcoming ${pendingCount === 1 ? "service needs" : "services need"} your answer`
            : "Let your worship leader know when you can serve"
        }
      />
      {isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : upcoming.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="Nothing to answer yet">
          Upcoming services will show up here.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2 lg:items-start">
          {upcoming.slice(0, limit).map((e) => {
            const entries = availability?.team?.byEvent[e.id];
            const yes = entries?.filter((x) => x.status === "available").length ?? 0;
            const isOpen = open === e.id;
            return (
              <li key={e.id} className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5">
                <div className="flex gap-3">
                  <DateTile date={e.date} />
                  <div className="min-w-0 flex-1">
                    <EventTypeBadge type={e.eventType} />
                    <Link href={`/events/${e.id}`} className="mt-1 block truncate font-semibold hover:underline">
                      {e.title}
                    </Link>
                    <p className="truncate text-sm text-muted-foreground">
                      {e.worshipLeader ? `WL ${e.worshipLeader}` : "Worship leader TBA"}
                    </p>
                  </div>
                </div>
                <div className="mt-3">
                  <AvailabilityPicker eventId={e.id} eventTitle={e.title} current={answered.get(e.id) ?? null} userId={user.id} />
                </div>
                {canSummary && availability?.team && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : e.id)}
                      aria-expanded={isOpen}
                      className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-gold-text"
                    >
                      Team: {yes} available
                      <ChevronDown className={cn("size-4 transition", isOpen && "rotate-180")} aria-hidden />
                    </button>
                    {isOpen && (
                      <div className="mt-2 rounded-2xl bg-background p-3">
                        <TeamSummary entries={entries} users={availability.team.users} />
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {upcoming.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + 12)}
          className="mt-4 min-h-12 w-full rounded-xl border font-semibold hover:bg-muted lg:mx-auto lg:block lg:w-64"
        >
          Show more
        </button>
      )}
    </div>
  );
}
