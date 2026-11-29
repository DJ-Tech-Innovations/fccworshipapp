"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="mx-4 mt-3 flex items-center gap-2 rounded-2xl bg-cream px-4 py-3 text-sm text-cream-foreground md:mx-8">
      <WifiOff className="size-4 shrink-0" aria-hidden />
      You&apos;re offline. Everything still works — your changes are saved on this phone and sync automatically when you&apos;re back
      online.
    </div>
  );
}
