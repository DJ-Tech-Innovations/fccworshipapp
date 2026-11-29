"use client";

import { CloudOff, RotateCcw } from "lucide-react";
import { useEffect } from "react";

/** Shared friendly error UI for route error boundaries. */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center rounded-3xl bg-card px-6 py-12 text-center shadow-sm ring-1 ring-foreground/5"
    >
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-cream-foreground">
        <CloudOff className="size-7" aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold">We couldn&apos;t reach the lineup sheet</h2>
      <p className="mt-1 text-muted-foreground">
        Check your connection and try again. If it keeps happening, let the Worship Director know.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground"
      >
        <RotateCcw className="size-4" aria-hidden /> Try again
      </button>
      {error.digest && <p className="mt-4 font-mono text-xs text-muted-foreground">Ref {error.digest}</p>}
    </div>
  );
}
