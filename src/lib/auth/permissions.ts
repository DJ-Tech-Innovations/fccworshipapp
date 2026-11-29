import type { Role } from "../constants";

/** Every permission the server checks. The UI uses the same table to hide controls. */
export const PERMISSIONS = {
  "lineup:edit": ["worship_leader", "admin"],
  "event:create": ["worship_leader", "admin"],
  "event:publish": ["worship_leader", "admin"],
  "event:set-leader": ["worship_leader", "admin"],
  "slides:toggle": ["media", "worship_leader", "admin"],
  "availability:self": ["worship_leader", "musician", "media", "admin"],
  "availability:summary": ["worship_leader", "admin"],
  "songs:add": ["worship_leader", "admin"],
  "songs:edit": ["worship_leader", "media", "admin"],
  "songs:delete": ["admin"],
  "users:manage": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export class ForbiddenError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class UnauthorizedError extends Error {
  constructor(message = "Please sign in again.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}
