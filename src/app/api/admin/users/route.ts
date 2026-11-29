import { withUser } from "@/lib/api";
import { listUsersWithHash } from "@/lib/db";

export const GET = withUser(async () => {
  const users = await listUsersWithHash();
  return {
    users: users
      .map(({ pinHash, ...u }) => ({ ...u, hasPin: Boolean(pinHash) }))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
  };
}, "users:manage");
