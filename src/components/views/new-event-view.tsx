"use client";

import { CalendarDays, CalendarRange, Loader2, Plus, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { createEventsAction } from "@/app/actions/lineup";
import { PageHeader, Panel } from "@/components/app/bits";
import { useOnline } from "@/components/app/offline-banner";
import { Input } from "@/components/ui/input";
import { useEvents, useSync, useSyncState } from "@/hooks/queries";
import { useServiceTypes } from "@/components/app/session-context";
import { SlotsEditor, type SlotDraft, slotsFromNames, slotsProblem } from "@/components/editor/slots-editor";
import { defaultSlotsFor } from "@/lib/service-types";
import { MONTH_NAMES, SAMBANG_GABI_END_DAY, SAMBANG_GABI_START_DAY } from "@/lib/constants";
import type { CreateEventsResult } from "@/lib/db/events-create";
import { allSundaysOfYear, dayOfWeek, formatLongDate, formatShortDate, isIsoDate, parseIsoDate, toIsoDate, todayManila } from "@/lib/time";
import { cn } from "@/lib/utils";

type Mode = "single" | "special" | "bulk";
type Bulk = "sundays-month" | "sundays" | "sambang-gabi";

const inputCls = "mt-1 h-12 rounded-xl text-base";

export function NewEventView() {
  const online = useOnline();
  const sync = useSync();
  const { syncing } = useSyncState();
  const { data } = useEvents();
  const thisYear = parseIsoDate(todayManila()).year;
  const [mode, setMode] = useState<Mode>("single");
  const [rows, setRows] = useState<DateRow[]>(() => [newDateRow()]);
  const serviceTypes = useServiceTypes();
  // Types for "Single date" (Special has its own tab).
  const singleTypes = serviceTypes.filter((t) => t.label !== "Special");
  const [singleType, setSingleType] = useState(singleTypes[0]?.label ?? "Sunday Service");
  const [specialTitle, setSpecialTitle] = useState("");
  const thisMonth = parseIsoDate(todayManila()).month;
  const [bulk, setBulk] = useState<Bulk>("sundays-month");
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(thisMonth);
  const [result, setResult] = useState<CreateEventsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [slots, setSlots] = useState<SlotDraft[]>(() =>
    slotsFromNames(defaultSlotsFor(serviceTypes, singleTypes[0]?.label ?? "Sunday Service")),
  );
  /** Starts the slot list from a type's defaults (when the type or tab changes). */
  const resetSlotsTo = (type: string) => setSlots(slotsFromNames(defaultSlotsFor(serviceTypes, type)));

  const existing = useMemo(() => new Set((data?.events ?? []).map((e) => `${e.date}|${e.eventType}`)), [data]);

  const bulkDates = useMemo(
    () =>
      bulk === "sundays"
        ? allSundaysOfYear(year)
        : bulk === "sundays-month"
          ? allSundaysOfYear(year).filter((d) => parseIsoDate(d).month === month)
          : Array.from({ length: SAMBANG_GABI_END_DAY - SAMBANG_GABI_START_DAY + 1 }, (_, i) =>
              toIsoDate(year, 12, SAMBANG_GABI_START_DAY + i),
            ),
    [bulk, year, month],
  );
  const bulkType = bulk === "sambang-gabi" ? "Sambang Gabi" : "Sunday Service";
  const bulkNew = bulkDates.filter((d) => !existing.has(`${d}|${bulkType}`));

  // Dates picked on the Dates / Special tabs (empty rows are ignored).
  const picked = rows.filter((r) => isIsoDate(r.date));
  const rowType = mode === "special" ? "Special" : singleType;
  const duplicate = picked.find((r, i) => picked.findIndex((x) => x.date === r.date) !== i);

  const warnings: string[] = [];
  if (mode !== "bulk") {
    for (const { date } of picked) {
      const d = formatShortDate(date);
      if (rowType === "Sunday Service" && dayOfWeek(date) !== 0) warnings.push(`${d} isn't a Sunday.`);
      if (rowType === "Sambang Gabi") {
        const { month, day } = parseIsoDate(date);
        if (month !== 12 || day < SAMBANG_GABI_START_DAY || day > SAMBANG_GABI_END_DAY) warnings.push(`${d}: Sambang Gabi runs Dec 14–23.`);
      }
      if (rowType !== "Special" && existing.has(`${date}|${rowType}`))
        warnings.push(`${d}: a ${rowType} already exists on that date and will be skipped.`);
    }
  }

  // What's still missing, explained instead of silently greying out the button.
  const missing =
    slotsProblem(slots) ??
    (mode !== "bulk" && picked.length === 0
      ? "Pick a date first (tap the calendar icon in the Date box)."
      : mode !== "bulk" && duplicate
        ? `${formatShortDate(duplicate.date)} is listed twice.`
        : mode === "special" && specialTitle.trim().length < 2
          ? "Give the special service a name."
          : mode === "bulk" && bulkNew.length === 0
            ? "All of these services already exist — nothing new to add."
            : null);

  const submit = () => {
    setResult(null);
    if (missing) {
      setError(missing);
      return;
    }
    setError(null);
    const slotNames = slots.map((x) => x.name.trim());
    const payload =
      mode === "single"
        ? {
            mode: "dates",
            eventType: singleType,
            dates: picked.map((r) => ({ date: r.date, title: singleType === "Sambang Gabi" ? undefined : r.title.trim() || undefined })),
            slots: slotNames,
          }
        : mode === "special"
          ? { mode: "special", dates: picked.map((r) => r.date), title: specialTitle, slots: slotNames }
          : bulk === "sundays-month"
            ? { mode: bulk, year, month, slots: slotNames }
            : { mode: bulk, year, slots: slotNames };
    start(async () => {
      const res = await createEventsAction(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult(res.data);
      if (res.data.created.length) {
        toast.success(
          `Added ${res.data.created.length} service${res.data.created.length === 1 ? "" : "s"} to the sheet — syncing them to this phone now`,
        );
        void sync();
      } else toast.info("Nothing new to add — those services already exist.");
    });
  };

  const tabs: { id: Mode; label: string; Icon: typeof CalendarDays }[] = [
    { id: "single", label: "Dates", Icon: CalendarDays },
    { id: "special", label: "Special", Icon: Sparkles },
    { id: "bulk", label: "Bulk", Icon: CalendarRange },
  ];

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeader title="New service" subtitle="Adds a formatted block to “Song Lineup” and the matching database rows." />

      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={mode === id}
            onClick={() => {
              setMode(id);
              setResult(null);
              setError(null);
              resetSlotsTo(
                id === "single" ? singleType : id === "special" ? "Special" : bulk === "sambang-gabi" ? "Sambang Gabi" : "Sunday Service",
              );
            }}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-muted-foreground",
              mode === id && "bg-card text-foreground shadow-sm",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      <Panel className="space-y-4">
        {mode === "single" && (
          <>
            <label className="block text-sm font-medium">
              Type
              <select
                value={singleType}
                onChange={(e) => {
                  setSingleType(e.target.value);
                  resetSlotsTo(e.target.value);
                }}
                className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-base"
              >
                {singleTypes.map((t) => (
                  <option key={t.id} value={t.label}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <DateRows
              rows={rows}
              onChange={(next) => {
                setRows(next);
                setError(null);
              }}
              nameLabel={singleType === "Sunday Service" ? "Occasion" : singleType === "Sambang Gabi" ? null : "Name"}
              namePlaceholder={singleType === "Sunday Service" ? "Optional, e.g. Palm Sunday" : `Optional — otherwise “${singleType}”`}
            />
          </>
        )}

        {mode === "special" && (
          <>
            <label className="block text-sm font-medium">
              Service name
              <Input
                value={specialTitle}
                onChange={(e) => setSpecialTitle(e.target.value)}
                placeholder="e.g. Good Friday Service"
                maxLength={80}
                className={inputCls}
              />
            </label>
            <DateRows
              rows={rows}
              onChange={(next) => {
                setRows(next);
                setError(null);
              }}
              nameLabel={null}
            />
          </>
        )}

        {mode === "bulk" && (
          <>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-1 text-sm font-medium">What to add</legend>
              {(
                [
                  ["sundays-month", "All Sundays of a month"],
                  ["sundays", "All Sundays of the year"],
                  ["sambang-gabi", "Sambang Gabi (Dec 14–23)"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4",
                    bulk === value && "border-gold bg-cream text-cream-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name="bulk"
                    value={value}
                    checked={bulk === value}
                    onChange={() => {
                      setBulk(value);
                      resetSlotsTo(value === "sambang-gabi" ? "Sambang Gabi" : "Sunday Service");
                    }}
                    className="size-4 accent-[var(--primary)]"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <div className={cn("grid gap-3", bulk === "sundays-month" && "grid-cols-2")}>
              {bulk === "sundays-month" && (
                <label className="block text-sm font-medium">
                  Month
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-base"
                  >
                    {MONTH_NAMES.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-sm font-medium">
                Year
                <select
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-base"
                >
                  {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="rounded-xl bg-muted px-3 py-2 text-sm">
              {bulkNew.length} new of {bulkDates.length} {bulk === "sambang-gabi" ? "nights" : "Sundays"}
              {bulk !== "sambang-gabi" &&
                bulkNew.length > 0 &&
                `: ${bulkNew
                  .map((d) => formatShortDate(d))
                  .join(", ")
                  .slice(0, 200)}`}
              {bulkNew.length < bulkDates.length && ` (${bulkDates.length - bulkNew.length} already exist and will be skipped)`}.
            </p>
          </>
        )}

        <SlotsEditor
          value={slots}
          onChange={(next) => {
            setSlots(next);
            setError(null);
          }}
          hint={`Starts from the “${mode === "special" ? "Special" : mode === "bulk" ? bulkType : singleType}” type's slots. Changes here apply to ${mode === "bulk" ? "these services" : "this service"} only.`}
        />

        {warnings.map((w) => (
          <p key={w} className="rounded-xl bg-cream px-3 py-2 text-sm text-cream-foreground">
            {w}
          </p>
        ))}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={submit}
          disabled={pending || !online}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {mode === "bulk" ? `Add ${bulkNew.length} services` : picked.length > 1 ? `Add ${picked.length} services` : "Add service"}
        </button>
        {!online && (
          <p className="text-center text-sm text-muted-foreground">
            You&apos;re offline. Creating services changes the sheet, so it needs internet.
          </p>
        )}
        {pending && mode === "bulk" && (
          <p className="text-center text-sm text-muted-foreground">Formatting the sheet — this can take a few seconds…</p>
        )}
      </Panel>

      {result && result.created.length > 0 && (
        <Panel>
          <h2 className="font-semibold">Added to the sheet</h2>
          <p className="text-sm text-muted-foreground">Sync to download them to this phone, then fill in the songs.</p>
          <ul className="mt-2 divide-y">
            {result.created.map((c) => {
              const synced = data?.events.some((e) => e.id === c.id);
              return (
                <li key={c.id}>
                  {synced ? (
                    <Link
                      href={`/events/${c.id}/edit`}
                      className="flex min-h-12 items-center justify-between gap-3 py-2 hover:text-gold-text"
                    >
                      <span className="min-w-0">
                        <strong>{c.title}</strong> <span className="text-muted-foreground">· {formatLongDate(c.date)}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold">Fill in →</span>
                    </Link>
                  ) : (
                    <p className="flex min-h-11 items-center py-2">
                      <strong>{c.title}</strong>&nbsp;<span className="text-muted-foreground">· {formatLongDate(c.date)}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {result.created.some((c) => !data?.events.some((e) => e.id === c.id)) && (
            <button
              type="button"
              disabled={syncing}
              onClick={async () => {
                const r = await sync();
                if (r.error) toast.error(r.error);
                else toast.success("Synced — the new services are on this phone");
              }}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-70"
            >
              {syncing ? "Syncing…" : "Sync now"}
            </button>
          )}
        </Panel>
      )}
    </div>
  );
}

interface DateRow {
  key: string;
  date: string;
  title: string;
}

let rowCounter = 0;
function newDateRow(): DateRow {
  rowCounter += 1;
  return { key: `date-${rowCounter}`, date: "", title: "" };
}

const MAX_DATES = 60;

/** One or more dates, each with an optional name/occasion. */
function DateRows({
  rows,
  onChange,
  nameLabel,
  namePlaceholder,
}: {
  rows: DateRow[];
  onChange: (rows: DateRow[]) => void;
  /** Label for the per-date name field, or null to hide it. */
  nameLabel: string | null;
  namePlaceholder?: string;
}) {
  const set = (i: number, patch: Partial<DateRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <fieldset>
      <legend className="text-sm font-medium">{rows.length > 1 ? "Dates" : "Date"}</legend>
      <ol className="mt-1 space-y-2">
        {rows.map((r, i) => (
          <li
            key={r.key}
            className={cn(
              "grid grid-cols-[minmax(0,1fr)_auto] gap-2",
              nameLabel && "max-sm:rounded-2xl max-sm:bg-muted/50 max-sm:p-2 sm:grid-cols-[13rem_minmax(0,1fr)_auto]",
            )}
          >
            <Input
              type="date"
              value={r.date}
              onChange={(e) => set(i, { date: e.target.value })}
              aria-label={`Date ${i + 1}`}
              className="h-12 min-w-0 rounded-xl bg-background text-base"
            />
            {nameLabel && (
              <Input
                value={r.title}
                onChange={(e) => set(i, { title: e.target.value })}
                maxLength={80}
                placeholder={namePlaceholder}
                aria-label={`${nameLabel} for date ${i + 1}`}
                className="col-span-2 h-12 rounded-xl bg-background text-base max-sm:order-last sm:col-span-1"
              />
            )}
            <button
              type="button"
              onClick={() => onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [newDateRow()])}
              className="flex size-12 items-center justify-center justify-self-end rounded-xl text-muted-foreground hover:bg-muted"
              aria-label={rows.length > 1 ? `Remove date ${i + 1}` : "Clear date"}
            >
              <X className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...rows, newDateRow()])}
        disabled={rows.length >= MAX_DATES}
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed px-4 text-sm font-semibold hover:bg-muted disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden /> Add another date
      </button>
    </fieldset>
  );
}
