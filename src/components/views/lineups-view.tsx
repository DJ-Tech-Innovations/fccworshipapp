"use client";

import { CalendarPlus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, LinkButton, PageHeader } from "@/components/app/bits";
import { useCan, useServiceTypes } from "@/components/app/session-context";
import { EventCard } from "@/components/lineup/event-card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEvents } from "@/hooks/queries";
import { type EventType, MONTH_NAMES } from "@/lib/constants";
import { filterEvents, type EventFilter } from "@/lib/queries";
import { cn } from "@/lib/utils";

const selectCls =
  "h-11 w-full rounded-xl border border-input bg-background px-3 text-base text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

type When = "upcoming" | "past" | "all";

export function LineupsView() {
  const canCreate = useCan("event:create");
  const serviceTypes = useServiceTypes();
  const { data, isPending } = useEvents();
  const [when, setWhen] = useState<When>("upcoming");
  const [filter, setFilter] = useState<EventFilter>({});
  const [showFilters, setShowFilters] = useState(false);

  const years = useMemo(() => [...new Set((data?.events ?? []).map((e) => e.year))].sort(), [data]);

  const results = useMemo(() => {
    if (!data) return [];
    const base = filterEvents(data.events, filter);
    if (when === "upcoming") return base.filter((e) => e.date >= data.today);
    if (when === "past") return base.filter((e) => e.date < data.today).reverse();
    return base;
  }, [data, filter, when]);

  const activeCount = [filter.year, filter.month, filter.eventType, filter.from, filter.to].filter(Boolean).length;
  const set = (patch: Partial<EventFilter>) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <div>
      <PageHeader
        title="Lineups"
        subtitle="Browse every service and its songs"
        action={
          canCreate ? (
            <LinkButton href="/events/new" variant="gold">
              <CalendarPlus className="size-4" aria-hidden /> New service
            </LinkButton>
          ) : undefined
        }
      />

      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 space-y-3 bg-background/90 px-4 py-2 backdrop-blur md:top-0 md:mx-0 md:px-0">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={filter.q ?? ""}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="Search by song title"
              className="h-11 rounded-xl pl-9 text-base"
              aria-label="Search by song title"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={cn(
              "relative inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold",
              showFilters && "border-gold bg-cream text-cream-foreground",
            )}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            <span className="hidden sm:inline">Filters</span>
            {activeCount > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
                {activeCount}
              </span>
            )}
          </button>
        </div>

        <div role="tablist" aria-label="When" className="grid grid-cols-3 rounded-xl bg-muted p-1 sm:inline-grid">
          {(["upcoming", "past", "all"] as const).map((w) => (
            <button
              key={w}
              role="tab"
              aria-selected={when === w}
              onClick={() => setWhen(w)}
              className={cn(
                "min-h-9 rounded-lg px-4 text-sm font-semibold text-muted-foreground capitalize transition",
                when === w && "bg-card text-foreground shadow-sm",
              )}
            >
              {w}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="grid max-h-[60dvh] grid-cols-2 gap-3 overflow-y-auto rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5 sm:grid-cols-3 md:max-h-none lg:grid-cols-5">
            <label className="text-sm font-medium">
              Year
              <select
                className={cn(selectCls, "mt-1")}
                value={filter.year ?? ""}
                onChange={(e) => set({ year: e.target.value ? Number(e.target.value) : undefined })}
              >
                <option value="">All</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Month
              <select
                className={cn(selectCls, "mt-1")}
                value={filter.month ?? ""}
                onChange={(e) => set({ month: e.target.value ? Number(e.target.value) : undefined })}
              >
                <option value="">All</option>
                {MONTH_NAMES.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-sm font-medium sm:col-span-1">
              Type
              <select
                className={cn(selectCls, "mt-1")}
                value={filter.eventType ?? ""}
                onChange={(e) => set({ eventType: (e.target.value || undefined) as EventType | undefined })}
              >
                <option value="">All types</option>
                {serviceTypes.map(({ label: t }) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              From
              <Input
                type="date"
                className="mt-1 h-11 rounded-xl text-base"
                value={filter.from ?? ""}
                onChange={(e) => set({ from: e.target.value || undefined })}
              />
            </label>
            <label className="text-sm font-medium">
              To
              <Input
                type="date"
                className="mt-1 h-11 rounded-xl text-base"
                value={filter.to ?? ""}
                onChange={(e) => set({ to: e.target.value || undefined })}
              />
            </label>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => setFilter((f) => ({ q: f.q }))}
                className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1 rounded-xl text-sm font-semibold text-muted-foreground hover:bg-muted sm:col-span-3 lg:col-span-5"
              >
                <X className="size-4" aria-hidden /> Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        {isPending ? (
          <div className="grid gap-3 md:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <EmptyState icon={SearchX} title="No services match">
            Try another song title, or clear the filters.
          </EmptyState>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
              {results.length} {results.length === 1 ? "service" : "services"}
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {results.map((e) => (
                <EventCard key={e.id} event={e} today={data!.today} showSongs={Boolean(filter.q)} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
