"use client";

import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Music4, PencilLine, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addUserAction, updateUserAction } from "@/app/actions/admin";
import { deleteSongAction } from "@/app/actions/team";
import { EmptyState, KeyBadge, PageHeader, Panel } from "@/components/app/bits";
import { useSessionUser } from "@/components/app/session-context";
import { RoleBadge } from "@/components/brand";
import { SongEditorDialog } from "@/components/lineup/song-editor-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { type AdminUser, QK, useAdminUsers, useSongs } from "@/hooks/queries";
import { patchBase } from "@/lib/offline/store";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/constants";
import type { Song } from "@/lib/db/types";
import { cn } from "@/lib/utils";

const inputCls = "mt-1 h-11 rounded-xl text-base";
const selectCls = "mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base";

function UserDialog({ user, open, onOpenChange }: { user: AdminUser | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const isNew = !user;
  const [name, setName] = useState(user?.name ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? "musician");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-3xl p-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isNew ? "Add team member" : `Edit ${user.name}`}</DialogTitle>
          <DialogDescription>PINs are hashed before they are saved — nobody (including admins) can read them back.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const res = isNew
                ? await addUserAction({ name, role, secret })
                : await updateUserAction({ id: user.id, name, role, ...(secret ? { secret } : {}) });
              if (!res.ok) {
                setError(res.error);
                return;
              }
              toast.success(isNew ? `${name} added — share their PIN with them in person` : "Saved");
              setSecret("");
              await qc.invalidateQueries({ queryKey: QK.adminUsers });
              onOpenChange(false);
            });
          }}
        >
          <label className="block text-sm font-medium">
            Name
            <Input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </label>
          <label className="block text-sm font-medium">
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={selectCls}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            {isNew ? "PIN or password" : "New PIN or password"}{" "}
            <span className="font-normal text-muted-foreground">{isNew ? "(4–6 digits, or 8+ characters)" : "(leave blank to keep)"}</span>
            <Input
              type="password"
              autoComplete="new-password"
              required={isNew}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              className={inputCls}
            />
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} {isNew ? "Add member" : "Save"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TeamTab() {
  const me = useSessionUser();
  const qc = useQueryClient();
  const { data: users, isPending } = useAdminUsers();
  const [editing, setEditing] = useState<{ user: AdminUser | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggleActive = async (u: AdminUser, active: boolean) => {
    setBusyId(u.id);
    const res = await updateUserAction({ id: u.id, active });
    setBusyId(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(active ? `${u.name} reactivated` : `${u.name} deactivated`);
    void qc.invalidateQueries({ queryKey: QK.adminUsers });
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setEditing({ user: null })}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <UserPlus className="size-4" aria-hidden /> Add member
        </button>
      </div>
      {isPending ? (
        Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
      ) : !users?.length ? (
        <EmptyState icon={Users} title="No team members yet">
          Add people here, or run the seed script (see README).
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {users.map((u) => (
            <li
              key={u.id}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-sm ring-1 ring-foreground/5",
                !u.active && "opacity-60",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {u.name} {u.id === me.id && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <RoleBadge role={u.role} />
                  {!u.hasPin && <span className="text-xs font-medium text-warning">No PIN set</span>}
                </div>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Switch
                  checked={u.active}
                  disabled={busyId === u.id || u.id === me.id}
                  onCheckedChange={(v) => toggleActive(u, v)}
                  aria-label={`${u.name} active`}
                />
                {u.active ? "Active" : "Inactive"}
              </label>
              <button
                type="button"
                onClick={() => setEditing({ user: u })}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold hover:bg-muted"
                aria-label={`Edit ${u.name} or reset PIN`}
              >
                <KeyRound className="size-4" aria-hidden /> Edit / reset PIN
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <UserDialog key={editing.user?.id ?? "new"} user={editing.user} open onOpenChange={(o) => !o && setEditing(null)} />}
    </div>
  );
}

function SongsTab() {
  const qc = useQueryClient();
  const { data: songs = [], isPending } = useSongs();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Song | null>(null);
  const [pending, start] = useTransition();
  const shown = songs.filter(
    (s) => !q || s.title.toLowerCase().includes(q.toLowerCase()) || s.artist.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search library"
            className="h-11 rounded-xl pl-9 text-base"
            aria-label="Search library"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({ song: { title: "", artist: "", defaultKey: "", chordsUrl: "", lyrics: "", chordpro: "" }, isNew: true })
          }
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden /> Add song
        </button>
      </div>
      {isPending ? (
        Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 rounded-2xl" />)
      ) : shown.length === 0 ? (
        <EmptyState icon={Music4} title="No songs found" />
      ) : (
        <ul className="divide-y rounded-2xl bg-card shadow-sm ring-1 ring-foreground/5">
          {shown.map((s) => (
            <li key={s.title} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[s.artist, s.lyrics ? "lyrics" : null, s.chordpro ? "chord chart" : null].filter(Boolean).join(" · ") ||
                    "No details yet"}
                </p>
              </div>
              <KeyBadge value={s.defaultKey} className="text-xs" />
              <button
                type="button"
                onClick={() => setEditing({ song: s, isNew: false })}
                className="flex size-11 items-center justify-center rounded-xl hover:bg-muted"
                aria-label={`Edit ${s.title}`}
              >
                <PencilLine className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setDeleting(s)}
                className="flex size-11 items-center justify-center rounded-xl text-destructive hover:bg-destructive/10"
                aria-label={`Delete ${s.title}`}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <SongEditorDialog open onOpenChange={(o) => !o && setEditing(null)} song={editing.song} titleEditable={editing.isNew} />}
      <AlertDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes it from the song library (lyrics and chord chart). Past lineups that used it are not changed. If the title still
              appears in a lineup it will come back as a basic entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={pending}
              onClick={() =>
                deleting &&
                start(async () => {
                  const title = deleting.title;
                  const res = await deleteSongAction({ title });
                  setDeleting(null);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success("Song deleted from the library");
                  patchBase<{ songs: Song[] }>(
                    "songs",
                    (d) => ({ songs: d.songs.filter((s) => s.title.toLowerCase() !== title.toLowerCase()) }),
                    qc,
                  );
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function AdminView() {
  const [tab, setTab] = useState<"team" | "songs">("team");
  return (
    <div>
      <PageHeader title="Admin" subtitle="Manage the team and the song library" />
      <div role="tablist" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:inline-grid sm:w-80">
        {(
          [
            ["team", "Team", Users],
            ["songs", "Song library", Music4],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-muted-foreground",
              tab === id && "bg-card text-foreground shadow-sm",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <Panel className="bg-transparent p-0 shadow-none ring-0 md:p-0">{tab === "team" ? <TeamTab /> : <SongsTab />}</Panel>
    </div>
  );
}
