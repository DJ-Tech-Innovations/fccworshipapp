"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  FileUp,
  KeyRound,
  Loader2,
  Music4,
  PencilLine,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addUserAction,
  deleteRoleAction,
  deleteServiceTypeAction,
  saveRoleAction,
  saveServiceTypeAction,
  updateUserAction,
} from "@/app/actions/admin";
import { SlotsEditor, type SlotDraft, slotsFromNames, slotsProblem } from "@/components/editor/slots-editor";
import { BUILT_IN_TYPE_LABELS, type ServiceType } from "@/lib/service-types";
import { deleteSongAction } from "@/app/actions/team";
import { EmptyState, KeyBadge, PageHeader, Panel } from "@/components/app/bits";
import { useRoles, useServiceTypes, useSessionUser } from "@/components/app/session-context";
import { useRouter } from "next/navigation";
import { RoleBadge } from "@/components/role-badge";
import { SongEditorDialog } from "@/components/lineup/song-editor-dialog";
import { SongImportDialog } from "@/components/admin/song-import-dialog";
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
import { type AdminUser, QK, useAdminUsers, useEvents, useSongs } from "@/hooks/queries";
import { patchBase } from "@/lib/offline/store";
import { ADMIN_ROLE, BUILT_IN_ROLES, type Role, SLOT_NAMES } from "@/lib/constants";
import { PERMISSION_LIST, type Permission, ROLE_COLORS, type RoleColor, type RoleDef } from "@/lib/auth/permissions";
import { ROLE_COLOR_LABELS, ROLE_TONE } from "@/lib/role-style";
import type { Song } from "@/lib/db/types";
import { cn } from "@/lib/utils";

const inputCls = "mt-1 h-11 rounded-xl text-base";
const selectCls = "mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base";

function UserDialog({ user, open, onOpenChange }: { user: AdminUser | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const isNew = !user;
  const [name, setName] = useState(user?.name ?? "");
  const roles = useRoles();
  const [role, setRole] = useState<Role>(user?.role ?? (roles.find((r) => r.id === "musician") ?? roles[0]).id);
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
            <select value={role} onChange={(e) => setRole(e.target.value)} className={selectCls}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
              {!roles.some((r) => r.id === role) && <option value={role}>{role} (deleted role)</option>}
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
      <div className="flex justify-end max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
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
        <ul className="grid gap-2 lg:grid-cols-2">
          {users.map((u) => (
            <li
              key={u.id}
              className={cn(
                "flex items-center gap-2 rounded-2xl bg-card py-2 pr-2 pl-4 shadow-sm ring-1 ring-foreground/5 sm:gap-3",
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
              <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm">
                <Switch
                  checked={u.active}
                  disabled={busyId === u.id || u.id === me.id}
                  onCheckedChange={(v) => toggleActive(u, v)}
                  aria-label={`${u.name} active`}
                />
                <span className="max-sm:sr-only">{u.active ? "Active" : "Inactive"}</span>
              </label>
              <button
                type="button"
                onClick={() => setEditing({ user: u })}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold hover:bg-muted sm:px-3"
                aria-label={`Edit ${u.name} or reset PIN`}
              >
                <KeyRound className="size-4" aria-hidden />
                <span className="max-sm:hidden">Edit / reset PIN</span>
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
  const [importing, setImporting] = useState(false);
  const [pending, start] = useTransition();
  const shown = songs.filter(
    (s) => !q || s.title.toLowerCase().includes(q.toLowerCase()) || s.artist.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <div className="relative col-span-2 sm:min-w-52 sm:flex-1">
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
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden /> Add song
        </button>
        <button
          type="button"
          onClick={() => setImporting(true)}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-card px-4 text-sm font-semibold hover:bg-muted"
        >
          <FileUp className="size-4" aria-hidden /> Import
        </button>
      </div>
      {isPending ? (
        Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 rounded-2xl" />)
      ) : shown.length === 0 ? (
        <EmptyState icon={Music4} title="No songs found" />
      ) : (
        <ul className="divide-y rounded-2xl bg-card shadow-sm ring-1 ring-foreground/5 lg:grid lg:grid-cols-2 lg:divide-y-0 lg:[&>li]:border-b">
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
      <SongImportDialog open={importing} onOpenChange={setImporting} />
      {editing && (
        <SongEditorDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          song={editing.song}
          titleEditable={editing.isNew}
          renamable={!editing.isNew}
        />
      )}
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

function RoleDialog({ role, onClose }: { role: RoleDef | null; onClose: () => void }) {
  const router = useRouter();
  const isNew = !role;
  const isAdminRole = role?.id === ADMIN_ROLE;
  const [label, setLabel] = useState(role?.label ?? "");
  const [color, setColor] = useState<RoleColor>(role?.color ?? "blue");
  const [showOnLogin, setShowOnLogin] = useState(role?.showOnLogin ?? true);
  const [permissions, setPermissions] = useState<Permission[]>(role?.permissions ?? ["availability:self"]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (p: Permission) => setPermissions((ps) => (ps.includes(p) ? ps.filter((x) => x !== p) : [...ps, p]));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "New role" : `Edit ${role.label}`}</DialogTitle>
          <DialogDescription>Choose what people with this role can do. Everyone can view lineups, songs and history.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const res = await saveRoleAction({ id: role?.id ?? "", label, color, permissions, showOnLogin });
              if (!res.ok) {
                setError(res.error);
                return;
              }
              toast.success(isNew ? `Role "${label}" created` : "Role saved");
              router.refresh(); // reload roles for badges, pickers and the sign-in screen
              onClose();
            });
          }}
        >
          <label className="block text-sm font-medium">
            Role name
            <Input
              required
              minLength={2}
              maxLength={40}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Sound Tech"
              className={inputCls}
            />
          </label>

          <fieldset>
            <legend className="text-sm font-medium">Colour</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {ROLE_COLORS.map((c) => (
                <label
                  key={c}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm",
                    color === c && "border-gold ring-2 ring-gold/40",
                  )}
                >
                  <input type="radio" name="role-color" value={c} checked={color === c} onChange={() => setColor(c)} className="sr-only" />
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", ROLE_TONE[c])}>{label || "Role"}</span>
                  {ROLE_COLOR_LABELS[c]}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={showOnLogin}
              onChange={(e) => setShowOnLogin(e.target.checked)}
              className="size-5 accent-[var(--primary)]"
            />
            Show on the &ldquo;What is your role?&rdquo; sign-in screen
          </label>

          <fieldset>
            <legend className="text-sm font-medium">Can do</legend>
            {isAdminRole ? (
              <p className="mt-1 rounded-xl bg-muted px-3 py-2 text-sm">
                The Admin role always has every permission, so nobody can be locked out.
              </p>
            ) : (
              <ul className="mt-1 divide-y rounded-2xl ring-1 ring-border">
                {PERMISSION_LIST.map((p) => (
                  <li key={p.id}>
                    <label className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={permissions.includes(p.id)}
                        onChange={() => toggle(p.id)}
                        className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="block text-sm font-medium">{p.label}</span>
                        <span className="block text-xs text-muted-foreground">{p.hint}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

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
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} {isNew ? "Create role" : "Save role"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RolesTab() {
  const roles = useRoles();
  const router = useRouter();
  const { data: users = [] } = useAdminUsers();
  const [editing, setEditing] = useState<{ role: RoleDef | null } | null>(null);
  const [deleting, setDeleting] = useState<RoleDef | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-3">
      <div className="flex justify-end max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
        <button
          type="button"
          onClick={() => setEditing({ role: null })}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden /> New role
        </button>
      </div>
      <ul className="grid gap-2 lg:grid-cols-2">
        {roles.map((r) => {
          const count = users.filter((u) => u.role === r.id).length;
          const builtIn = (BUILT_IN_ROLES as readonly string[]).includes(r.id);
          const perms =
            r.id === ADMIN_ROLE ? ["Everything"] : PERMISSION_LIST.filter((p) => r.permissions.includes(p.id)).map((p) => p.label);
          return (
            <li key={r.id} className="rounded-2xl bg-card px-4 py-3 shadow-sm ring-1 ring-foreground/5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", ROLE_TONE[r.color])}>{r.label}</span>
                <span className="text-xs text-muted-foreground">
                  {count} {count === 1 ? "person" : "people"}
                  {builtIn && " · built-in"}
                  {!r.showOnLogin && " · hidden on sign-in"}
                </span>
                <span className="ml-auto flex">
                  <button
                    type="button"
                    onClick={() => setEditing({ role: r })}
                    className="flex size-11 items-center justify-center rounded-xl hover:bg-muted"
                    aria-label={`Edit ${r.label}`}
                  >
                    <PencilLine className="size-4" aria-hidden />
                  </button>
                  {!builtIn && (
                    <button
                      type="button"
                      onClick={() => setDeleting(r)}
                      className="flex size-11 items-center justify-center rounded-xl text-destructive hover:bg-destructive/10"
                      aria-label={`Delete ${r.label}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{perms.length ? perms.join(" · ") : "View only"}</p>
            </li>
          );
        })}
      </ul>
      {editing && <RoleDialog key={editing.role?.id ?? "new"} role={editing.role} onClose={() => setEditing(null)} />}
      <AlertDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the &ldquo;{deleting?.label}&rdquo; role?</AlertDialogTitle>
            <AlertDialogDescription>Only roles that nobody has can be deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={pending}
              onClick={() =>
                deleting &&
                start(async () => {
                  const res = await deleteRoleAction({ id: deleting.id });
                  setDeleting(null);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success("Role deleted");
                  router.refresh();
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

function ServiceTypeDialog({ type, onClose }: { type: ServiceType | null; onClose: () => void }) {
  const router = useRouter();
  const isNew = !type;
  const builtIn = Boolean(type && BUILT_IN_TYPE_LABELS.includes(type.label));
  const [label, setLabel] = useState(type?.label ?? "");
  const [color, setColor] = useState<RoleColor>(type?.color ?? "green");
  const [slots, setSlots] = useState<SlotDraft[]>(() => slotsFromNames(type?.defaultSlots ?? [...SLOT_NAMES]));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "New service type" : `Edit ${type.label}`}</DialogTitle>
          <DialogDescription>
            New services of this type start with these song slots. Each service can still change its own slots.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = slotsProblem(slots);
            if (problem) return setError(problem);
            setError(null);
            start(async () => {
              const res = await saveServiceTypeAction({ id: type?.id ?? "", label, color, defaultSlots: slots.map((x) => x.name.trim()) });
              if (!res.ok) return setError(res.error);
              toast.success(isNew ? `Service type "${label}" added` : "Service type saved");
              router.refresh(); // reload types for the New service form, filters and badges
              onClose();
            });
          }}
        >
          <label className="block text-sm font-medium">
            Name
            <Input
              required
              minLength={2}
              maxLength={40}
              value={label}
              disabled={builtIn}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Youth Service"
              className={inputCls}
            />
            {builtIn && <span className="mt-1 block text-xs font-normal text-muted-foreground">Built-in types keep their name.</span>}
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Colour</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {ROLE_COLORS.map((c) => (
                <label
                  key={c}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm",
                    color === c && "border-gold ring-2 ring-gold/40",
                  )}
                >
                  <input type="radio" name="type-color" value={c} checked={color === c} onChange={() => setColor(c)} className="sr-only" />
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", ROLE_TONE[c])}>{label || "Type"}</span>
                  {ROLE_COLOR_LABELS[c]}
                </label>
              ))}
            </div>
          </fieldset>
          <SlotsEditor value={slots} onChange={setSlots} label="Default song slots" />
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
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} {isNew ? "Add service type" : "Save service type"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ServiceTypesTab() {
  const types = useServiceTypes();
  const router = useRouter();
  const { data } = useEvents();
  const [editing, setEditing] = useState<{ type: ServiceType | null } | null>(null);
  const [deleting, setDeleting] = useState<ServiceType | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-3">
      <div className="flex justify-end max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
        <button
          type="button"
          onClick={() => setEditing({ type: null })}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden /> New service type
        </button>
      </div>
      <ul className="grid gap-2 lg:grid-cols-2">
        {types.map((t) => {
          const count = (data?.events ?? []).filter((e) => e.eventType === t.label).length;
          const builtIn = BUILT_IN_TYPE_LABELS.includes(t.label);
          return (
            <li key={t.id} className="rounded-2xl bg-card px-4 py-3 shadow-sm ring-1 ring-foreground/5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", ROLE_TONE[t.color])}>{t.label}</span>
                <span className="text-xs text-muted-foreground">
                  {count} {count === 1 ? "service" : "services"}
                  {builtIn && " · built-in"}
                </span>
                <span className="ml-auto flex">
                  <button
                    type="button"
                    onClick={() => setEditing({ type: t })}
                    className="flex size-11 items-center justify-center rounded-xl hover:bg-muted"
                    aria-label={`Edit ${t.label}`}
                  >
                    <PencilLine className="size-4" aria-hidden />
                  </button>
                  {!builtIn && (
                    <button
                      type="button"
                      onClick={() => setDeleting(t)}
                      className="flex size-11 items-center justify-center rounded-xl text-destructive hover:bg-destructive/10"
                      aria-label={`Delete ${t.label}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {t.defaultSlots.length} slots: {t.defaultSlots.join(" · ")}
              </p>
            </li>
          );
        })}
      </ul>
      {editing && <ServiceTypeDialog key={editing.type?.id ?? "new"} type={editing.type} onClose={() => setEditing(null)} />}
      <AlertDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the &ldquo;{deleting?.label}&rdquo; service type?</AlertDialogTitle>
            <AlertDialogDescription>Only types that no service uses can be deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={pending}
              onClick={() =>
                deleting &&
                start(async () => {
                  const res = await deleteServiceTypeAction({ id: deleting.id });
                  setDeleting(null);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success("Service type deleted");
                  router.refresh();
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
  const [tab, setTab] = useState<"team" | "roles" | "types" | "songs">("team");
  return (
    <div>
      <PageHeader title="Admin" subtitle="Manage the team, roles, service types and the song library" />
      <div role="tablist" className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1 sm:inline-grid sm:w-[36rem]">
        {(
          [
            ["team", "Team", "Team", Users],
            ["roles", "Roles", "Roles", ShieldCheck],
            ["types", "Service types", "Types", CalendarDays],
            ["songs", "Songs", "Songs", Music4],
          ] as const
        ).map(([id, label, short, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold text-muted-foreground sm:min-h-11 sm:flex-row sm:gap-1.5 sm:text-sm",
              tab === id && "bg-card text-foreground shadow-sm",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="max-w-full truncate sm:hidden" aria-hidden>
              {short}
            </span>
            <span className="max-sm:sr-only">{label}</span>
          </button>
        ))}
      </div>
      <Panel className="bg-transparent p-0 shadow-none ring-0 md:p-0">
        {tab === "team" ? <TeamTab /> : tab === "roles" ? <RolesTab /> : tab === "types" ? <ServiceTypesTab /> : <SongsTab />}
      </Panel>
    </div>
  );
}
