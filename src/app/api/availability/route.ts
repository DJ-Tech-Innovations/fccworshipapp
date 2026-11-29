import { can } from "@/lib/auth/permissions";
import { getAvailability, getUsers } from "@/lib/db";
import { withUser } from "@/lib/api";

export interface TeamAvailabilityEntry {
  userId: string;
  name: string;
  role: string;
  status: "available" | "maybe" | "unavailable" | "no_response";
  note: string;
}

export const GET = withUser(async (user) => {
  const all = await getAvailability();
  const mine = all.filter((a) => a.userId === user.id);
  if (!can(user.role, "availability:summary")) return { mine, team: null };

  const users = (await getUsers()).filter((u) => u.role !== "admin");
  const byEvent: Record<string, TeamAvailabilityEntry[]> = {};
  const index = new Map(all.map((a) => [`${a.eventId}|${a.userId}`, a]));
  const eventIds = [...new Set(all.map((a) => a.eventId))];
  for (const eventId of eventIds) {
    byEvent[eventId] = users.map((u) => {
      const a = index.get(`${eventId}|${u.id}`);
      return { userId: u.id, name: u.name, role: u.role, status: a?.status ?? "no_response", note: a?.note ?? "" };
    });
  }
  return { mine, team: { users: users.map((u) => ({ id: u.id, name: u.name, role: u.role })), byEvent } };
});
