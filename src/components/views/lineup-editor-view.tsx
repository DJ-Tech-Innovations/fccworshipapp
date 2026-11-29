"use client";

import { AlertTriangle, ArrowLeft, CalendarX2, Copy, History, ListOrdered, Loader2, Lock, Save, Send } from "lucide-react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { EmptyState, LinkButton, Panel, StatusBadge } from "@/components/app/bits";
import { EventTypeBadge } from "@/components/event-type-badge";
import { RequirePermission } from "@/components/app/require-permission";
import { useCan, useSessionUser } from "@/components/app/session-context";
import { SongCombobox } from "@/components/editor/song-combobox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAvailability, useEvents, useKeyOptions, useQueueChange, useSongs, useSync, useSyncState } from "@/hooks/queries";
import { updateEventSlotsAction } from "@/app/actions/lineup";
import { useOnline } from "@/components/app/offline-banner";
import { newSlot, type SlotDraft, SlotsEditor, slotsProblem } from "@/components/editor/slots-editor";
import { SLOT_FIELDS } from "@/lib/constants";
import type { EventWithSlots, SlotValues } from "@/lib/db/types";
import { isDone, songHistory } from "@/lib/queries";
import { savedNote } from "@/lib/offline/sync";
import { formatLongDate, formatShortDate } from "@/lib/time";
import { cn } from "@/lib/utils";

type EditableValues = Omit<SlotValues, "submitted_by">;

interface Snapshot {
  leader: string;
  slots: Record<number, SlotValues>;
}

function snapshotOf(event: EventWithSlots): Snapshot {
  return {
    leader: event.worshipLeader,
    slots: Object.fromEntries(event.slots.map((s) => [s.slotOrder, Object.fromEntries(SLOT_FIELDS.map((f) => [f, s[f]])) as SlotValues])),
  };
}

function editable(v: SlotValues): EditableValues {
  return {
    song_title: v.song_title,
    artist_version: v.artist_version,
    key: v.key,
    song_leader: v.song_leader,
    link: v.link,
    notes: v.notes,
  };
}

const sameSnapshot = (a: Snapshot, b: Snapshot) => JSON.stringify(a) === JSON.stringify(b);
const inputCls = "h-11 rounded-xl text-base";

export function LineupEditorView() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequirePermission permission="lineup:edit" redirectTo={`/events/${id}`}>
      <LineupEditor id={id} />
    </RequirePermission>
  );
}

function LineupEditor({ id }: { id: string }) {
  const user = useSessionUser();
  const canPublish = useCan("event:publish");
  const router = useRouter();
  const queueChange = useQueueChange();
  const { data, isPending } = useEvents();
  const { data: songs = [] } = useSongs();
  const { data: keys = [] } = useKeyOptions();
  const { data: availability } = useAvailability();
  const event = data?.events.find((e) => e.id === id);

  const [loaded, setLoaded] = useState<Snapshot | null>(null);
  const [leader, setLeader] = useState("");
  const [form, setForm] = useState<Record<number, EditableValues>>({});
  const [copyOpen, setCopyOpen] = useState(false);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const initialized = useRef(false);

  const reset = (e: EventWithSlots) => {
    const snap = snapshotOf(e);
    setLoaded(snap);
    setLeader(snap.leader);
    setForm(Object.fromEntries(Object.entries(snap.slots).map(([k, v]) => [k, editable(v)])));
  };

  useEffect(() => {
    if (event && !initialized.current) {
      initialized.current = true;
      reset(event);
    }
  }, [event]);

  const dirty = useMemo(() => {
    if (!loaded) return false;
    if (leader.trim() !== loaded.leader.trim()) return true;
    return Object.entries(form).some(([k, v]) =>
      (Object.keys(v) as (keyof EditableValues)[]).some((f) => v[f].trim() !== (loaded.slots[Number(k)]?.[f] ?? "").trim()),
    );
  }, [form, leader, loaded]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const remoteChanged = Boolean(event && loaded && !sameSnapshot(snapshotOf(event), loaded));
  const history = useMemo(() => (data ? songHistory(data.events.filter((e) => e.id !== id)) : []), [data, id]);
  const historyByTitle = useMemo(() => new Map(history.map((h) => [h.title.toLowerCase(), h])), [history]);
  const people = availability?.team?.users ?? [];
  const leaders = people.filter((u) => u.role === "worship_leader");

  if (isPending || (event && !loaded)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 rounded-3xl" />
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-64 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (!event || !loaded) {
    return (
      <EmptyState icon={CalendarX2} title="Service not found" action={<LinkButton href="/lineups">Back to lineups</LinkButton>}>
        It may have been removed from the spreadsheet.
      </EmptyState>
    );
  }

  if (isDone(event, data!.today)) {
    return (
      <EmptyState icon={Lock} title="This service is done" action={<LinkButton href={`/events/${event.id}`}>View the lineup</LinkButton>}>
        {event.title} has already happened, so its lineup is locked and can&apos;t be edited.
      </EmptyState>
    );
  }

  const setField = (order: number, patch: Partial<EditableValues>) => setForm((f) => ({ ...f, [order]: { ...f[order], ...patch } }));

  const save = (publish: boolean) => {
    const slots = event.slots
      .map((s) => ({ slotOrder: s.slotOrder, values: form[s.slotOrder], expected: loaded.slots[s.slotOrder] }))
      .filter((s) => s.values && s.expected);
    // Saved on this phone; it goes to the sheet on the next Sync.
    queueChange(
      { kind: "lineup", eventId: event.id, submittedBy: user.name, slots, leader: { value: leader, expected: loaded.leader }, publish },
      `${publish ? "Lineup + publish" : "Lineup"} · ${event.title}`,
    );
    toast.success(`${publish ? "Saved and published" : "Lineup saved"}${savedNote()}`);
    initialized.current = false;
    router.push(`/events/${event.id}`);
  };

  return (
    <div className="space-y-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-24">
      <Link
        href={`/events/${event.id}`}
        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to service
      </Link>

      <Panel>
        <div className="flex flex-wrap items-center gap-1.5">
          <EventTypeBadge type={event.eventType} />
          <StatusBadge status={event.status} />
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Edit: {event.title}</h1>
        <p className="text-muted-foreground">{formatLongDate(event.date, true)}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-medium">
            Worship Leader
            <Input
              list="wl-names"
              value={leader}
              onChange={(e) => setLeader(e.target.value)}
              placeholder="Who is leading?"
              className={cn(inputCls, "mt-1")}
            />
            <datalist id="wl-names">
              {leaders.map((u) => (
                <option key={u.id} value={u.name} />
              ))}
            </datalist>
          </label>
          <button
            type="button"
            onClick={() => setCopyOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold hover:bg-muted"
          >
            <Copy className="size-4" aria-hidden /> Copy from another service
          </button>
          <button
            type="button"
            onClick={() => setSlotsOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold hover:bg-muted"
          >
            <ListOrdered className="size-4" aria-hidden /> Edit slots
          </button>
        </div>
      </Panel>

      {remoteChanged && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-cream p-4 text-cream-foreground ring-1 ring-gold/40">
          <AlertTriangle className="size-5 shrink-0" aria-hidden />
          <p className="flex-1 text-sm">
            The last Sync brought in changes to this lineup (maybe made directly in Google Sheets) since you opened it.
          </p>
          <button
            type="button"
            onClick={() => reset(event)}
            className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            Load latest
          </button>
        </div>
      )}

      <ol className="space-y-4">
        {event.slots.map((slot) => {
          const v = form[slot.slotOrder];
          if (!v) return null;
          const used = historyByTitle.get(v.song_title.trim().toLowerCase());
          const recent = used?.dates.filter((d) => d.date <= event.date).slice(0, 3) ?? [];
          return (
            <li key={slot.id}>
              <Panel className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
                    {slot.slotOrder}
                  </span>
                  <h2 className="font-semibold">{slot.slot}</h2>
                </div>
                <SongCombobox
                  label={`${slot.slot} song title`}
                  value={v.song_title}
                  songs={songs}
                  onChange={(t) => setField(slot.slotOrder, { song_title: t })}
                  onPick={(song) =>
                    setField(slot.slotOrder, {
                      song_title: song.title,
                      artist_version: v.artist_version || song.artist,
                      key: v.key || song.defaultKey,
                    })
                  }
                />
                {used && recent.length > 0 && (
                  <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <History className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    Used {used.count}× · last on {recent.map((d) => formatShortDate(d.date)).join(", ")}
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                  <label className="block text-sm font-medium">
                    Artist / Version
                    <Input
                      value={v.artist_version}
                      onChange={(e) => setField(slot.slotOrder, { artist_version: e.target.value })}
                      className={cn(inputCls, "mt-1")}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Key
                    <select
                      value={v.key}
                      onChange={(e) => setField(slot.slotOrder, { key: e.target.value })}
                      className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 font-mono text-base"
                    >
                      <option value="">—</option>
                      {v.key && !keys.includes(v.key) && <option value={v.key}>{v.key}</option>}
                      {keys.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium">
                    Song Leader
                    <Input
                      list="team-names"
                      value={v.song_leader}
                      onChange={(e) => setField(slot.slotOrder, { song_leader: e.target.value })}
                      className={cn(inputCls, "mt-1")}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    YouTube / Lyrics link
                    <Input
                      type="url"
                      inputMode="url"
                      placeholder="https://"
                      value={v.link}
                      onChange={(e) => setField(slot.slotOrder, { link: e.target.value })}
                      className={cn(inputCls, "mt-1")}
                    />
                  </label>
                </div>
                <label className="block text-sm font-medium">
                  Notes
                  <Textarea
                    rows={2}
                    value={v.notes}
                    onChange={(e) => setField(slot.slotOrder, { notes: e.target.value })}
                    className="mt-1 rounded-xl text-base"
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  Submitted by: <strong>{v.song_title.trim() ? user.name : "—"}</strong>
                  {loaded.slots[slot.slotOrder]?.submitted_by && loaded.slots[slot.slotOrder].submitted_by !== user.name && (
                    <> (was {loaded.slots[slot.slotOrder].submitted_by})</>
                  )}
                </p>
              </Panel>
            </li>
          );
        })}
      </ol>
      <datalist id="team-names">
        {people.map((u) => (
          <option key={u.id} value={u.name} />
        ))}
      </datalist>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 border-t bg-background/95 px-4 py-3 shadow-[0_-4px_12px_rgb(0_0_0/0.06)] backdrop-blur md:sticky md:bottom-0 md:z-30 md:-mx-8 md:px-8 md:shadow-none">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-2">
          {dirty && <span className="mr-auto text-sm text-muted-foreground">Unsaved changes</span>}
          <button
            type="button"
            disabled={!dirty && event.status === "published"}
            onClick={() => save(false)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold hover:bg-muted disabled:opacity-50"
          >
            <Save className="size-4" aria-hidden />
            {event.status === "published" ? "Save changes" : "Save draft"}
          </button>
          {canPublish && event.status === "draft" && (
            <button
              type="button"
              onClick={() => save(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-4 font-semibold text-gold-foreground disabled:opacity-50"
            >
              <Send className="size-4" aria-hidden /> Save &amp; publish
            </button>
          )}
        </div>
      </div>

      {slotsOpen && (
        <EditSlotsDialog
          event={event}
          dirty={dirty}
          onClose={() => setSlotsOpen(false)}
          onSaved={() => {
            // Reload the form from the updated service once the sync brings it in.
            initialized.current = false;
            setSlotsOpen(false);
          }}
        />
      )}

      <CopyFromDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        events={(data?.events ?? []).filter((e) => e.id !== id && e.slots.some((s) => s.song_title))}
        onCopy={(source) => {
          setForm((f) => {
            const next = { ...f };
            for (const s of source.slots) {
              if (!next[s.slotOrder]) continue;
              next[s.slotOrder] = {
                song_title: s.song_title,
                artist_version: s.artist_version,
                key: s.key,
                song_leader: s.song_leader,
                link: s.link,
                notes: s.notes,
              };
            }
            return next;
          });
          toast.success(`Copied songs from ${source.title}. Review, then save.`);
          setCopyOpen(false);
        }}
      />
    </div>
  );
}

/** Add, remove, rename and reorder this service's slots (changes the sheet right away). */
function EditSlotsDialog({
  event,
  dirty,
  onClose,
  onSaved,
}: {
  event: EventWithSlots;
  dirty: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const online = useOnline();
  const sync = useSync();
  const { outbox } = useSyncState();
  const [slots, setSlots] = useState<SlotDraft[]>(() => event.slots.map((x) => newSlot(x.slot, x.id)));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = outbox.some((i) => "eventId" in i.op && i.op.eventId === event.id);
  const removedWithSongs = event.slots.filter((x) => x.song_title && !slots.some((d) => d.id === x.id));

  const save = () => {
    const problem =
      slotsProblem(slots) ??
      (!online
        ? "Changing slots needs internet."
        : dirty
          ? "Save or discard your song changes first, then edit the slots."
          : waiting
            ? "This service has changes that haven't synced yet. Tap Sync first."
            : null);
    if (problem) return setError(problem);
    setError(null);
    start(async () => {
      const res = await updateEventSlotsAction({ eventId: event.id, slots: slots.map((x) => ({ id: x.id, name: x.name.trim() })) });
      if (!res.ok) return setError(res.error);
      toast.success(`Slots updated — ${res.data.slots} slot${res.data.slots === 1 ? "" : "s"}`);
      onSaved();
      await sync();
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Song slots · {event.title}</DialogTitle>
          <DialogDescription>
            Rename, reorder, add or remove slots. Songs move with their slot. This updates the Google Sheet right away.
          </DialogDescription>
        </DialogHeader>
        <SlotsEditor value={slots} onChange={setSlots} label="Slots for this service" />
        {removedWithSongs.length > 0 && (
          <p className="rounded-xl bg-cream px-3 py-2 text-sm text-cream-foreground">
            Removing {removedWithSongs.map((x) => `“${x.slot}” (${x.song_title})`).join(", ")} also removes{" "}
            {removedWithSongs.length === 1 ? "its song" : "their songs"} from this lineup.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-4 font-semibold hover:bg-muted">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-60"
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save slots
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CopyFromDialog({
  open,
  onOpenChange,
  events,
  onCopy,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  events: EventWithSlots[];
  onCopy: (e: EventWithSlots) => void;
}) {
  const [q, setQ] = useState("");
  const list = [...events]
    .reverse()
    .filter(
      (e) =>
        !q || e.title.toLowerCase().includes(q.toLowerCase()) || e.slots.some((s) => s.song_title.toLowerCase().includes(q.toLowerCase())),
    )
    .slice(0, 30);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Copy a previous lineup</DialogTitle>
          <DialogDescription>The songs fill in below. Nothing is saved until you press Save.</DialogDescription>
        </DialogHeader>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search service or song"
          className="h-11 rounded-xl text-base"
        />
        <ul className="space-y-2">
          {list.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onCopy(e)}
                className="w-full rounded-2xl border p-3 text-left hover:border-gold hover:bg-cream/50"
              >
                <p className="font-semibold">
                  {e.title} <span className="font-normal text-muted-foreground">· {formatShortDate(e.date)}</span>
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {e.slots
                    .filter((s) => s.song_title)
                    .map((s) => s.song_title)
                    .join(" · ")}
                </p>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">No lineups with songs yet.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
