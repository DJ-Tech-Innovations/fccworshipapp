import { WifiOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/brand";

export const metadata: Metadata = { title: "Offline" };

/** Precached by the service worker; shown when a page that was never opened is requested offline. */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <BrandMark className="size-14" />
      <span className="flex size-14 items-center justify-center rounded-2xl bg-cream text-cream-foreground">
        <WifiOff className="size-7" aria-hidden />
      </span>
      <h1 className="text-2xl font-bold">You&apos;re offline</h1>
      <p className="max-w-sm text-muted-foreground">
        This page hasn&apos;t been saved on your phone yet. Lineups you&apos;ve already opened still work — go back and open them from Home.
      </p>
      <Link href="/" className="inline-flex min-h-12 items-center rounded-2xl bg-primary px-6 font-semibold text-primary-foreground">
        Go to Home
      </Link>
    </main>
  );
}
