"use client";

import { AlertTriangle, CloudUpload, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useOutboxActions, useSync, useSyncState } from "@/hooks/queries";
import { type EventsData, rebaseLineup } from "@/lib/offline/ops";
import { readBase } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
}

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** The one place the app syncs: sends this phone's changes, then downloads the latest. */
export function SyncButton({ className }: { className?: string }) {
  const { outbox, syncing, lastSyncedAt, lastError } = useSyncState();
  const sync = useSync();
  const now = useNow();
  const [panelOpen, setPanelOpen] = useState(false);
  const pending = outbox.length;
  const problems = outbox.filter((i) => i.error).length;

  const onSync = async () => {
    const r = await sync();
    if (r.error) {
      toast.error(r.error);
      return;
    }
    if (r.failed > 0) {
      toast.warning(`${r.failed} change${r.failed === 1 ? "" : "s"} couldn't be saved — tap to review`, {
        action: { label: "Review", onClick: () => setPanelOpen(true) },
      });
    } else {
      toast.success(r.sent ? `Synced — ${r.sent} change${r.sent === 1 ? "" : "s"} sent to the sheet` : "Up to date");
    }
  };

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {pending > 0 && (
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className={cn(
            "inline-flex min-h-11 items-center gap-1 rounded-full px-2.5 text-xs font-semibold",
            problems ? "text-destructive" : "text-gold-text",
          )}
          aria-label={`${pending} change${pending === 1 ? "" : "s"} not synced yet. Review`}
        >
          {problems ? <AlertTriangle className="size-4" aria-hidden /> : <CloudUpload className="size-4" aria-hidden />}
          {pending}
        </button>
      )}
      <button
        type="button"
        onClick={onSync}
        disabled={syncing}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition active:scale-[0.97] disabled:opacity-80"
      >
        <RefreshCw className={cn("size-4", syncing && "animate-spin")} aria-hidden />
        <span className="flex flex-col items-start leading-tight">
          <span>{syncing ? "Syncing…" : "Sync"}</span>
          <span className="text-[10px] font-medium opacity-80" aria-live="polite">
            {lastError && !syncing ? "Last try failed" : lastSyncedAt ? ago(now - lastSyncedAt) : "Never synced"}
          </span>
        </span>
      </button>
      <OutboxPanel open={panelOpen} onOpenChange={setPanelOpen} onSync={onSync} />
    </div>
  );
}

function OutboxPanel({ open, onOpenChange, onSync }: { open: boolean; onOpenChange: (o: boolean) => void; onSync: () => void }) {
  const { outbox, syncing } = useSyncState();
  const { discard, replace } = useOutboxActions();

  const keepMine = (id: string) => {
    const base = readBase<EventsData>("events");
    if (!base) return;
    replace(outbox.map((i) => (i.id === id ? rebaseLineup(i, base) : i)));
    toast.info("Your version will overwrite the sheet on the next Sync.");
  };

  const retry = (id: string) => replace(outbox.map((i) => (i.id === id ? { ...i, error: undefined } : i)));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-3xl p-5">
        <SheetHeader className="p-0">
          <SheetTitle>Changes on this phone</SheetTitle>
          <SheetDescription>
            These haven&apos;t reached the Google Sheet yet. They sync automatically when you&apos;re online, or tap Sync now.
          </SheetDescription>
        </SheetHeader>
        {outbox.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">Everything is synced. 🎉</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {outbox.map((item) => (
              <li key={item.id} className={cn("rounded-2xl p-3 ring-1 ring-border", item.error && "bg-destructive/5 ring-destructive/30")}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{item.label}</p>
                    <p className="text-xs text-muted-foreground">
                      Saved {new Date(item.createdAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                    {item.error && <p className="mt-1 text-sm text-destructive">{item.error.message}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => discard(item.id)}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted"
                    aria-label={`Discard: ${item.label}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                {item.error?.code === "conflict" && item.op.kind === "lineup" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => discard(item.id)}
                      className="min-h-11 rounded-xl border px-3 text-sm font-semibold hover:bg-muted"
                    >
                      Use the sheet&apos;s version
                    </button>
                    <button
                      type="button"
                      onClick={() => keepMine(item.id)}
                      className="min-h-11 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"
                    >
                      Keep mine
                    </button>
                  </div>
                )}
                {item.error && item.error.code !== "conflict" && (
                  <button
                    type="button"
                    onClick={() => retry(item.id)}
                    className="mt-2 min-h-11 rounded-xl border px-3 text-sm font-semibold hover:bg-muted"
                  >
                    Try again on next Sync
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-primary-foreground disabled:opacity-70"
        >
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} aria-hidden /> {syncing ? "Syncing…" : "Sync now"}
        </button>
      </SheetContent>
    </Sheet>
  );
}
