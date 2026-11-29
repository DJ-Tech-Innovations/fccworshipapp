"use client";

import { ArrowLeft, CalendarX2, Guitar, ListMusic, Mic2, MonitorPlay, PencilLine, Send, Undo2, Lock } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AvailabilityPicker } from "@/components/availability/availability-picker";
import { TeamSummary } from "@/components/availability/team-summary";
import { DoneBadge, EmptyState, LinkButton, Panel, StatusBadge } from "@/components/app/bits";
import { EventTypeBadge } from "@/components/event-type-badge";
import { isDone } from "@/lib/queries";
import { savedNote } from "@/lib/offline/sync";
import { useCan, useSessionUser } from "@/components/app/session-context";
import { ChordsPanel } from "@/components/lineup/chords-panel";
import { DateTile } from "@/components/lineup/event-card";
import { LyricsPanel } from "@/components/lineup/lyrics-panel";
import { SlotList } from "@/components/lineup/slot-list";
import { Skeleton } from "@/components/ui/skeleton";
import { useAvailability, useEvents, useQueueChange, useSongs } from "@/hooks/queries";
import { formatLongDate, relativeDayLabel } from "@/lib/time";
import { cn } from "@/lib/utils";

type Tab = "lineup" | "chords" | "lyrics";

export function EventDetailView() {
  const { id } = useParams<{ id: string }>();
  const user = useSessionUser();
  const canEdit = useCan("lineup:edit");
  const canPublish = useCan("event:publish");
  const canSummary = useCan("availability:summary");
  const queueChange = useQueueChange();
  const { data, isPending } = useEvents();
  const { data: songs = [] } = useSongs();
  const { data: availability } = useAvailability();
  const [tab, setTab] = useState<Tab>(user.role === "musician" ? "chords" : user.role === "media" ? "lyrics" : "lineup");

  const setStatus = (status: "draft" | "published", title: string) => {
    queueChange({ kind: "status", eventId: id, status }, `${status === "published" ? "Publish" : "Unpublish"} · ${title}`);
    toast.success(`${status === "published" ? "Published" : "Moved back to draft"}${savedNote()}`);
  };

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 rounded-3xl" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  const event = data?.events.find((e) => e.id === id);
  if (!event) {
    return (
      <EmptyState icon={CalendarX2} title="Service not found" action={<LinkButton href="/lineups">Back to lineups</LinkButton>}>
        It may have been removed from the spreadsheet.
      </EmptyState>
    );
  }

  const isPast = isDone(event, data!.today);
  const rel = relativeDayLabel(event.date, data!.today);
  const mine = availability?.mine.find((a) => a.eventId === id)?.status ?? null;
  const tabs: { id: Tab; label: string; Icon: typeof ListMusic }[] = [
    { id: "lineup", label: "Lineup", Icon: ListMusic },
    { id: "chords", label: "Keys & chords", Icon: Guitar },
    { id: "lyrics", label: "Lyrics", Icon: MonitorPlay },
  ];

  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0 xl:grid-cols-[22rem_minmax(0,1fr)]">
      {/* Summary: on top on phones, a sticky side column on desktops */}
      <div className="space-y-5 lg:sticky lg:top-6">
        <Link
          href="/lineups"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> Lineups
        </Link>

        <Panel className="flex flex-col gap-4 md:flex-row md:items-center lg:flex-col lg:items-stretch">
          <div className="flex min-w-0 flex-1 gap-4">
            <DateTile date={event.date} className={isPast ? "w-16 bg-success/12 text-success" : "w-16"} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <EventTypeBadge type={event.eventType} />
                {isPast ? <DoneBadge /> : <StatusBadge status={event.status} />}
                {rel && <span className="text-xs font-semibold text-gold-text">{rel}</span>}
              </div>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-balance break-words sm:text-2xl">{event.title}</h1>
              <p className="text-muted-foreground">{formatLongDate(event.date, true)}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm">
                <Mic2 className="size-4 text-gold-text" aria-hidden />
                {event.worshipLeader ? (
                  <span>
                    Worship Leader: <strong>{event.worshipLeader}</strong>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Worship leader TBA</span>
                )}
              </p>
            </div>
          </div>
          {!isPast && (canEdit || canPublish) && (
            <div className="grid auto-cols-fr grid-flow-col gap-2 md:flex md:shrink-0 lg:grid">
              {canEdit && (
                <LinkButton href={`/events/${event.id}/edit`} variant="secondary">
                  <PencilLine className="size-4" aria-hidden /> Edit lineup
                </LinkButton>
              )}
              {canPublish &&
                (event.status === "draft" ? (
                  <button
                    type="button"
                    onClick={() => setStatus("published", event.title)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-semibold text-gold-foreground disabled:opacity-60"
                  >
                    <Send className="size-4" aria-hidden /> Publish
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStatus("draft", event.title)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-60"
                  >
                    <Undo2 className="size-4" aria-hidden /> Unpublish
                  </button>
                ))}
            </div>
          )}
        </Panel>

        {isPast && (
          <p role="status" className="flex items-center gap-2 rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium text-success">
            <Lock className="size-4 shrink-0" aria-hidden />
            This service is done. Its lineup is kept for reference and can no longer be edited.
          </p>
        )}

        {!isPast && (
          <Panel>
            <p className="mb-2 text-sm font-semibold">Can you serve at this one?</p>
            <AvailabilityPicker eventId={event.id} eventTitle={event.title} current={mine} userId={user.id} />
            {canSummary && availability?.team && (
              <div className="mt-4">
                <TeamSummary entries={availability.team.byEvent[event.id]} users={availability.team.users} />
              </div>
            )}
          </Panel>
        )}
      </div>

      <div className="space-y-5">
        <div role="tablist" aria-label="View" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
          {tabs.map(({ id: t, label, Icon }) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs font-semibold text-muted-foreground transition min-[400px]:min-h-11 min-[400px]:flex-row min-[400px]:gap-1.5 min-[400px]:px-2 min-[400px]:text-sm",
                tab === t && "bg-card text-foreground shadow-sm",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {tab === "lineup" && <SlotList slots={event.slots} songs={songs} editableEvent={canEdit && !isPast ? event : undefined} />}
          {tab === "chords" && (
            <ChordsPanel slots={event.slots} songs={songs} eventId={event.id} eventTitle={event.title} locked={isPast} />
          )}
          {tab === "lyrics" && <LyricsPanel slots={event.slots} songs={songs} eventId={event.id} locked={isPast} />}
        </div>
      </div>
    </div>
  );
}
