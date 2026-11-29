"use client";

import { ErrorPanel } from "@/components/app/error-panel";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="px-4 py-10">
      <ErrorPanel error={error} reset={reset} />
    </div>
  );
}
