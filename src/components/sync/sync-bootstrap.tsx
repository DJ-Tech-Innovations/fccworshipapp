"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CloudDownload, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { toast } from "sonner";
import { useSync, useSyncState } from "@/hooks/queries";
import { getSnapshot, loadLocal } from "@/lib/offline/store";
import { LogoLoader } from "@/components/app/logo-loader";

/**
 * Loads this device's saved lineups on start, then syncs automatically
 * whenever there is internet: when the app opens online, and the moment the
 * connection comes back. Offline, everything keeps working from the phone and
 * changes wait in the outbox. The Sync button still works any time.
 */
export function SyncBootstrap({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { loaded, hasData, syncing, lastError } = useSyncState();
  const sync = useSync();

  useEffect(() => {
    loadLocal(qc);

    const autoSync = async () => {
      if (!navigator.onLine) return;
      // A patchy connection can drop and return many times a minute; don't sync on every blip.
      const last = getSnapshot().lastSyncedAt;
      if (last && Date.now() - last < 20_000 && getSnapshot().outbox.length === 0) return;
      const r = await sync();
      // Stay quiet when all is well; only speak up when something needs attention.
      if (r.failed > 0)
        toast.warning(`${r.failed} change${r.failed === 1 ? "" : "s"} couldn't be saved — tap the badge next to Sync to review`);
      else if (r.sent > 0) toast.success(`Back online — ${r.sent} change${r.sent === 1 ? "" : "s"} sent to the sheet`);
    };

    void autoSync();
    window.addEventListener("online", autoSync);
    return () => window.removeEventListener("online", autoSync);
  }, [qc, sync]);

  if (!loaded || hasData) return children;

  // First download on this device: show the launch screen while it runs.
  if (syncing) return <LogoLoader message="Downloading the lineups…" />;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-foreground/5">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-cream-foreground">
        <CloudDownload className="size-7" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-semibold">Download the lineups</h1>
      <p className="mt-1 text-muted-foreground">
        The app keeps everything on this phone so it works without internet. It downloads automatically when you&apos;re online — connect to
        the internet, or tap below.
      </p>
      {lastError && !syncing && <p className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{lastError}</p>}
      <button
        type="button"
        disabled={syncing}
        onClick={async () => {
          const r = await sync();
          if (!r.error) toast.success("All set — the lineups are on this phone now");
        }}
        className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-6 font-semibold text-primary-foreground disabled:opacity-70"
      >
        <RefreshCw className={syncing ? "size-4 animate-spin" : "size-4"} aria-hidden />
        {syncing ? "Downloading…" : "Download now"}
      </button>
    </div>
  );
}
