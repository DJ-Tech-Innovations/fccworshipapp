"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { MAX_SLOT_NAME, MAX_SLOTS } from "@/lib/constants";

export interface SlotDraft {
  /** Stable key for React. */
  key: string;
  /** Existing slot id (keeps its song); absent for new slots. */
  id?: string;
  name: string;
}

let counter = 0;
export function newSlot(name = "", id?: string): SlotDraft {
  counter += 1;
  return { key: `slot-${counter}-${Date.now()}`, id, name };
}

export function slotsFromNames(names: string[]): SlotDraft[] {
  return names.map((n) => newSlot(n));
}

/** Add, remove, rename and reorder song slots. */
export function SlotsEditor({
  value,
  onChange,
  label = "Song slots",
  hint,
}: {
  value: SlotDraft[];
  onChange: (next: SlotDraft[]) => void;
  label?: string;
  hint?: string;
}) {
  const id = useId();
  const set = (i: number, patch: Partial<SlotDraft>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <fieldset aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className="text-sm font-medium">{label}</legend>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <ol className="mt-2 space-y-2">
        {value.map((slot, i) => (
          <li key={slot.key} className="flex items-center gap-1.5">
            <span className="w-6 shrink-0 text-center text-sm font-semibold text-muted-foreground">{i + 1}</span>
            <Input
              value={slot.name}
              maxLength={MAX_SLOT_NAME}
              onChange={(e) => set(i, { name: e.target.value })}
              placeholder="Slot name, e.g. Praise 2"
              aria-label={`Slot ${i + 1} name`}
              className="h-11 min-w-0 flex-1 rounded-xl text-base"
            />
            <button
              type="button"
              onClick={() => move(i, -1)}
              disabled={i === 0}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-muted disabled:opacity-30"
              aria-label={`Move slot ${i + 1} up`}
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => move(i, 1)}
              disabled={i === value.length - 1}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-muted disabled:opacity-30"
              aria-label={`Move slot ${i + 1} down`}
            >
              <ArrowDown className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              disabled={value.length <= 1}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-destructive hover:bg-destructive/10 disabled:opacity-30"
              aria-label={`Remove slot ${i + 1}`}
            >
              <X className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...value, newSlot()])}
        disabled={value.length >= MAX_SLOTS}
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed px-4 text-sm font-semibold hover:bg-muted disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden /> Add slot
      </button>
    </fieldset>
  );
}

/** Problem with a slot list, or null when it's fine. */
export function slotsProblem(slots: SlotDraft[]): string | null {
  if (slots.length === 0) return "Add at least one song slot.";
  if (slots.some((s) => !s.name.trim())) return "Give every song slot a name (or remove the empty one).";
  if (slots.length > MAX_SLOTS) return `A service can have at most ${MAX_SLOTS} song slots.`;
  return null;
}
