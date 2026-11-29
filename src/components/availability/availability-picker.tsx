"use client";

import { Check, CircleHelp, X } from "lucide-react";
import { toast } from "sonner";
import { useQueueChange } from "@/hooks/queries";
import { savedNote } from "@/lib/offline/sync";
import type { AvailabilityStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

const OPTIONS: { value: AvailabilityStatus; label: string; Icon: typeof Check; on: string }[] = [
  { value: "available", label: "Available", Icon: Check, on: "bg-success text-white ring-success" },
  { value: "maybe", label: "Maybe", Icon: CircleHelp, on: "bg-warning text-white ring-warning dark:text-black" },
  { value: "unavailable", label: "Can't make it", Icon: X, on: "bg-destructive text-white ring-destructive" },
];

export function AvailabilityPicker({
  eventId,
  current,
  userId,
  eventTitle,
  compact = false,
}: {
  eventId: string;
  eventTitle: string;
  current: AvailabilityStatus | null;
  userId: string;
  compact?: boolean;
}) {
  const queueChange = useQueueChange();
  const choose = (status: AvailabilityStatus) => {
    if (status === current) return;
    queueChange({ kind: "availability", eventId, userId, status, note: "" }, `Availability · ${eventTitle}`);
    toast.success(
      `${status === "available" ? "See you there! 🙌" : status === "maybe" ? "Marked as maybe" : "Thanks for letting us know"}${savedNote()}`,
    );
  };

  return (
    <div role="radiogroup" aria-label="Your availability" className={cn("grid grid-cols-3 gap-2", compact && "gap-1.5")}>
      {OPTIONS.map(({ value, label, Icon, on }) => {
        const active = current === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => choose(value)}
            className={cn(
              "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs leading-tight font-semibold ring-1 ring-border transition active:scale-[0.98] min-[400px]:min-h-11 min-[400px]:flex-row min-[400px]:gap-1.5 min-[400px]:px-2 min-[400px]:text-sm",
              active ? on : "bg-background hover:bg-muted",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className={cn(compact && "sr-only sm:not-sr-only")}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
