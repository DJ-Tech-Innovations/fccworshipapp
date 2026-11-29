"use client";

import { ArrowLeft, ChevronRight, FileSpreadsheet, Loader2, Sheet as SheetIcon, X } from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { importSongsAction, importSongsFromTabAction } from "@/app/actions/team";
import { KeyBadge } from "@/components/app/bits";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useSongs, useSync } from "@/hooks/queries";
import type { Song } from "@/lib/db/types";
import { type ImportCell, type ImportProblem, IMPORT_FIELDS, parseCsv, rowsToSongs, templateCsv } from "@/lib/song-import";
import { IMPORT_CHUNK_MAX, songSchema } from "@/lib/validation";
import { cn } from "@/lib/utils";

/** Keep each request well under the 1 MB server-action body limit. */
const CHUNK_BYTES = 700_000;
const PREVIEW_LIMIT = 100;

type Step = "choose" | "file" | "tab";

interface Prepared {
  fileName: string;
  songs: Song[];
  problems: ImportProblem[];
  columns: string[];
}

async function readFile(file: File): Promise<ImportCell[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt") || file.type === "text/csv") {
    return parseCsv(await file.text());
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as unknown as ImportCell[][];
  }
  if (name.endsWith(".xls")) throw new Error("Old .xls files can't be read. In Excel, save it as .xlsx or CSV and try again.");
  throw new Error("That file type isn't supported. Choose an .xlsx or .csv file.");
}

function chunk(songs: Song[]): Song[][] {
  const out: Song[][] = [];
  let cur: Song[] = [];
  let bytes = 0;
  for (const s of songs) {
    const size = JSON.stringify(s).length * 2;
    if (cur.length && (cur.length >= IMPORT_CHUNK_MAX || bytes + size > CHUNK_BYTES)) {
      out.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(s);
    bytes += size;
  }
  if (cur.length) out.push(cur);
  return out;
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(["﻿" + templateCsv()], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "song-import-template.csv" });
  a.click();
  URL.revokeObjectURL(url);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function summaryText(r: { created: number; updated: number; unchanged: number }) {
  const parts = [`${r.created} added`, `${r.updated} updated`];
  if (r.unchanged) parts.push(`${r.unchanged} unchanged`);
  return parts.join(", ");
}

export function SongImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: library = [] } = useSongs();
  const sync = useSync();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("choose");
  const [updateExisting, setUpdateExisting] = useState(true);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tabProblems, setTabProblems] = useState<ImportProblem[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const known = useMemo(() => new Set(library.map((s) => s.title.toLowerCase())), [library]);
  const existingCount = prepared ? prepared.songs.filter((s) => known.has(s.title.toLowerCase())).length : 0;
  const newCount = (prepared?.songs.length ?? 0) - existingCount;
  const toImport = updateExisting ? (prepared?.songs.length ?? 0) : newCount;

  const reset = () => {
    setStep("choose");
    setPrepared(null);
    setError(null);
    setTabProblems(null);
    setProgress(null);
  };

  const close = () => {
    if (pending) return;
    onOpenChange(false);
    // Let the closing animation finish before the content changes.
    setTimeout(reset, 200);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      const parsed = rowsToSongs(await readFile(file));
      const songs: Song[] = [];
      const problems = [...parsed.problems];
      for (const r of parsed.rows) {
        const res = songSchema.safeParse(r.song);
        if (res.success) songs.push(res.data);
        else problems.push({ row: r.row, message: `${res.error.issues[0]?.message ?? "Invalid"} (“${r.song.title}”)` });
      }
      problems.sort((a, b) => a.row - b.row);
      const columns = IMPORT_FIELDS.filter((f) => parsed.columns.includes(f.field)).map((f) => f.label);
      setPrepared({ fileName: file.name, songs, problems, columns });
      setStep("file");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      setReading(false);
    }
  };

  const importFile = () =>
    prepared &&
    start(async () => {
      setError(null);
      const totals = { created: 0, updated: 0, unchanged: 0 };
      const chunks = chunk(prepared.songs);
      for (let i = 0; i < chunks.length; i++) {
        if (chunks.length > 1) setProgress(`Importing ${i + 1} of ${chunks.length}…`);
        const res = await importSongsAction({ songs: chunks[i], updateExisting });
        if (!res.ok) {
          setProgress(null);
          const done = totals.created + totals.updated + totals.unchanged;
          setError(done ? `${res.error} ${summaryText(totals)} before it stopped.` : res.error);
          if (done) void sync();
          return;
        }
        totals.created += res.data.created;
        totals.updated += res.data.updated;
        totals.unchanged += res.data.unchanged;
      }
      setProgress(null);
      toast.success(`Imported: ${summaryText(totals)}`);
      void sync();
      onOpenChange(false);
      setTimeout(reset, 200);
    });

  const importTab = () =>
    start(async () => {
      setError(null);
      setTabProblems(null);
      const res = await importSongsFromTabAction({ updateExisting });
      if (!res.ok) return void setError(res.error);
      const r = res.data;
      if (r.pending === 0) {
        setError(
          "Nothing is waiting in the Song Import tab. Every row is already imported. To import a row again, set its import_status to “pending”.",
        );
        return;
      }
      toast.success(`Imported: ${summaryText(r)}`);
      void sync();
      if (r.remaining) setTabProblems(r.problems.filter((p) => !/were combined/.test(p.message)));
      else {
        onOpenChange(false);
        setTimeout(reset, 200);
      }
    });

  const title = step === "file" ? "Review import" : step === "tab" ? "Import from the sheet" : "Import songs";

  return (
    <Sheet open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col gap-0 rounded-t-[1.75rem] border-0 p-0 data-[side=bottom]:border-t-0 sm:bottom-6 sm:rounded-[1.75rem] sm:ring-1 sm:ring-foreground/10"
      >
        {/* Header */}
        <header className="flex items-center gap-1 px-2 pt-2 pb-1">
          {step === "choose" ? (
            <span className="size-11 shrink-0" aria-hidden />
          ) : (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep("choose");
              }}
              disabled={pending}
              className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
              aria-label="Back"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </button>
          )}
          <SheetTitle className="flex-1 truncate text-center text-base font-semibold">{title}</SheetTitle>
          <button
            type="button"
            onClick={close}
            disabled={pending}
            className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
            aria-label="Close"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>

        {/* Body */}
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4",
            step === "choose" ? "pb-[max(1.25rem,env(safe-area-inset-bottom))]" : "pb-4",
          )}
        >
          {step === "choose" && (
            <ChooseStep
              reading={reading}
              onPickFile={() => fileInput.current?.click()}
              onPickTab={() => {
                setError(null);
                setStep("tab");
              }}
            />
          )}
          {step === "file" && prepared && (
            <FileStep
              prepared={prepared}
              known={known}
              newCount={newCount}
              existingCount={existingCount}
              updateExisting={updateExisting}
              onReplace={() => fileInput.current?.click()}
              reading={reading}
              disabled={pending}
            />
          )}
          {step === "tab" && <TabStep problems={tabProblems} />}

          {step !== "choose" && <UpdateToggle checked={updateExisting} onChange={setUpdateExisting} disabled={pending} />}

          {error && (
            <p role="alert" className="mt-4 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        {/* Footer: primary action in thumb reach */}
        {step !== "choose" && (
          <footer className="border-t bg-popover px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              disabled={pending || (step === "file" && toImport === 0)}
              onClick={step === "file" ? importFile : importTab}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-base font-semibold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-40"
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {pending
                ? (progress ?? "Importing…")
                : step === "file"
                  ? toImport === 0
                    ? "Nothing new to import"
                    : `Import ${plural(toImport, "song")}`
                  : "Import from Song Import tab"}
            </button>
          </footer>
        )}

        <input
          ref={fileInput}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

/* ───────────────────────────── Steps ───────────────────────────── */

function ChooseStep({ reading, onPickFile, onPickTab }: { reading: boolean; onPickFile: () => void; onPickTab: () => void }) {
  return (
    <div className="pt-1">
      <SheetDescription className="px-1 text-center text-sm text-muted-foreground">Add many songs to the library at once.</SheetDescription>

      <div className="mt-5 overflow-hidden rounded-2xl bg-muted/60">
        <SourceRow
          icon={reading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-5" aria-hidden />}
          title={reading ? "Reading file…" : "Upload a file"}
          detail="Excel (.xlsx) or CSV"
          onClick={onPickFile}
          disabled={reading}
        />
        <div className="ml-16 h-px bg-border" />
        <SourceRow
          icon={<SheetIcon className="size-5" aria-hidden />}
          title="Song Import tab"
          detail="Paste rows in the Google Sheet"
          onClick={onPickTab}
          disabled={reading}
        />
      </div>

      <section className="mt-6 px-1">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Columns</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {IMPORT_FIELDS.map((f) => (
            <li
              key={f.field}
              className={cn(
                "rounded-lg px-2 py-1 font-mono text-xs",
                f.field === "title" ? "bg-cream text-cream-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {f.header}
              {f.field === "title" && <span className="sr-only"> (required)</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Only <span className="font-medium text-foreground">title</span> is required. Put the headings in the first row.
        </p>
        <button
          type="button"
          onClick={downloadTemplate}
          className="-mx-1 mt-1 inline-flex min-h-11 items-center px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline dark:text-gold-text"
        >
          Download a template (.csv)
        </button>
      </section>
    </div>
  );
}

function SourceRow({
  icon,
  title,
  detail,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-16 w-full items-center gap-3 px-3 py-3 text-left transition-colors active:bg-foreground/5 disabled:opacity-60"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-sm dark:text-gold-text">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">{title}</span>
        <span className="block truncate text-sm text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground/70" aria-hidden />
    </button>
  );
}

function FileStep({
  prepared,
  known,
  newCount,
  existingCount,
  updateExisting,
  onReplace,
  reading,
  disabled,
}: {
  prepared: Prepared;
  known: Set<string>;
  newCount: number;
  existingCount: number;
  updateExisting: boolean;
  onReplace: () => void;
  reading: boolean;
  disabled: boolean;
}) {
  const shown = prepared.songs.slice(0, PREVIEW_LIMIT);
  return (
    <div className="pt-1">
      <SheetDescription className="sr-only">Check the songs found in the file before importing them.</SheetDescription>
      {/* File */}
      <div className="flex items-center gap-3 rounded-2xl bg-muted/60 py-2 pr-2 pl-3">
        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{prepared.fileName}</p>
          <p className="truncate text-xs text-muted-foreground">{prepared.columns.join(" · ") || "No columns recognised"}</p>
        </div>
        <button
          type="button"
          onClick={onReplace}
          disabled={disabled || reading}
          className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-card disabled:opacity-50 dark:text-gold-text"
        >
          {reading ? "Reading…" : "Change"}
        </button>
      </div>

      {/* Counts */}
      <dl className="mt-3 grid grid-cols-3 divide-x rounded-2xl border text-center">
        <Stat label="New" value={newCount} />
        <Stat label={updateExisting ? "Update" : "Skip"} value={existingCount} muted={!updateExisting} />
        <Stat label="Issues" value={prepared.problems.length} warn={prepared.problems.length > 0} />
      </dl>

      {prepared.problems.length > 0 && <ProblemList problems={prepared.problems} />}

      {/* Preview */}
      {shown.length > 0 && (
        <section className="mt-5">
          <h3 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {plural(prepared.songs.length, "song")}
          </h3>
          <ul className="mt-2 divide-y overflow-hidden rounded-2xl border">
            {shown.map((s) => {
              const exists = known.has(s.title.toLowerCase());
              return (
                <li key={s.title} className={cn("flex min-h-14 items-center gap-3 px-3 py-2", exists && !updateExisting && "opacity-45")}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.9375rem] font-medium">{s.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {exists ? (updateExisting ? "Updates existing" : "Already in library") : s.artist || "No artist"}
                      {exists && s.artist ? ` · ${s.artist}` : ""}
                    </p>
                  </div>
                  {s.defaultKey ? <KeyBadge value={s.defaultKey} className="shrink-0 text-xs" /> : null}
                </li>
              );
            })}
          </ul>
          {prepared.songs.length > PREVIEW_LIMIT && (
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              Showing the first {PREVIEW_LIMIT}. All {prepared.songs.length} will be imported.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, muted, warn }: { label: string; value: number; muted?: boolean; warn?: boolean }) {
  return (
    <div className="px-1 py-3">
      <dd
        className={cn(
          "text-2xl leading-none font-semibold tabular-nums",
          muted && "text-muted-foreground",
          warn && "text-amber-700 dark:text-amber-400",
        )}
      >
        {value}
      </dd>
      <dt className="mt-1.5 text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}

function TabStep({ problems }: { problems: ImportProblem[] | null }) {
  const steps = [
    <>
      Open the <span className="font-semibold">Song Import</span> tab in the Google Sheet.
    </>,
    <>Paste your songs under the headings, one song per row.</>,
    <>Come back here and import.</>,
  ];
  return (
    <div className="pt-1">
      <SheetDescription className="sr-only">Import the songs pasted into the Song Import tab of the Google Sheet.</SheetDescription>
      <ol className="space-y-4">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-gold tabular-nums dark:bg-secondary">
              {i + 1}
            </span>
            <p className="pt-0.5 text-[0.9375rem] leading-snug">{s}</p>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
        New rows are also imported automatically whenever an admin taps Sync. Each row&apos;s result is written in{" "}
        <span className="font-mono text-xs">import_status</span>; rows marked imported are skipped next time. Set it to
        &ldquo;pending&rdquo; to import a row again.
      </p>
      {problems && problems.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">{plural(problems.length, "row")} couldn&apos;t be imported:</p>
          <ProblemList problems={problems} defaultOpen />
        </div>
      )}
    </div>
  );
}

function UpdateToggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return (
    <div className="mt-5 rounded-2xl bg-muted/60 px-4 py-3">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="text-[0.9375rem] font-medium">Update existing songs</span>
        <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
      </label>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted-foreground">
        {checked
          ? "Filled-in cells replace what's in the library. Blank cells are left as they are."
          : "Songs already in the library are skipped."}{" "}
        A new song with no artist or key gets the ones used most recently in past lineups.
      </p>
    </div>
  );
}

function ProblemList({ problems, defaultOpen = false }: { problems: ImportProblem[]; defaultOpen?: boolean }) {
  return (
    <details className="group mt-3 rounded-2xl bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" open={defaultOpen}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {plural(problems.length, "row")} need attention
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <ul className="max-h-40 space-y-1.5 overflow-y-auto px-4 pb-3 text-[0.8125rem]">
        {problems.map((p, i) => (
          <li key={i} className="flex gap-2">
            <span className="w-[4.5rem] shrink-0 font-mono tabular-nums opacity-70">Row {p.row}</span>
            <span className="min-w-0 flex-1 break-words">{p.message}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
