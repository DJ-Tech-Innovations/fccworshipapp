import type { Role } from "@/lib/constants";
import type { TeamEntry } from "@/hooks/queries";
import { RoleBadge } from "@/components/role-badge";
import { cn } from "@/lib/utils";

const GROUPS: { status: TeamEntry["status"]; label: string; dot: string }[] = [
  { status: "available", label: "Available", dot: "bg-success" },
  { status: "maybe", label: "Maybe", dot: "bg-warning" },
  { status: "unavailable", label: "Can't make it", dot: "bg-destructive" },
  { status: "no_response", label: "No answer yet", dot: "bg-muted-foreground/50" },
];

/** Worship-leader view: who is available for a service, grouped by answer. */
export function TeamSummary({ entries, users }: { entries: TeamEntry[] | undefined; users: { id: string; name: string; role: Role }[] }) {
  const list: TeamEntry[] =
    entries ?? users.map((u) => ({ userId: u.id, name: u.name, role: u.role, status: "no_response" as const, note: "" }));
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">Team availability</p>
      <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {GROUPS.map((g) => {
          const n = list.filter((e) => e.status === g.status).length;
          return n ? <span key={g.status} className={g.dot} style={{ width: `${(n / list.length) * 100}%` }} /> : null;
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {GROUPS.map((g) => {
          const people = list.filter((e) => e.status === g.status);
          if (!people.length) return null;
          return (
            <div key={g.status}>
              <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase">
                <span className={cn("size-2 rounded-full", g.dot)} aria-hidden /> {g.label} · {people.length}
              </p>
              <ul className="mt-1 space-y-1">
                {people.map((p) => (
                  <li key={p.userId} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{p.name}</span>
                    <RoleBadge role={p.role} className="px-2 py-0 text-[11px]" />
                    {p.note && <span className="text-muted-foreground">“{p.note}”</span>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
