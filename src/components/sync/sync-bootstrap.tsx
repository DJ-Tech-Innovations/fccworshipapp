"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CloudDownload, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { toast } from "sonner";
import { useSync, useSyncState } from "@/hooks/queries";
import { loadLocal } from "@/lib/offline/store";

/**
 * Loads this device's saved lineups on start. If the device has never synced
 * (first sign-in), shows a one-time "Download lineups" screen instead of the
 * app — after that, nothing downloads until the user taps Sync.
 */
export function SyncBootstrap({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { loaded, hasData, syncing, lastError } = useSyncState();
  const sync = useSync();

  useEffect(() => {
    loadLocal(qc);
  }, [qc]);

  if (!loaded || hasData) return children;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-foreground/5">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-cream-foreground">
        <CloudDownload className="size-7" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-semibold">Download the lineups</h1>
      <p className="mt-1 text-muted-foreground">
        The app keeps everything on this phone so it works without internet. Download once now; after that, tap <strong>Sync</strong>{" "}
        whenever you want the latest.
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
