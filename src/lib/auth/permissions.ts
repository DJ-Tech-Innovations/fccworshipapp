import { ADMIN_ROLE, type Role } from "../constants";

/**
 * Every permission the server checks. Roles (stored in the hidden "Roles" tab
 * and managed by admins) are just a name, a colour and a set of these.
 */
export const PERMISSION_LIST = [
  { id: "lineup:edit", label: "Edit lineups", hint: "Pick songs, keys, song leaders, links and notes" },
  { id: "event:publish", label: "Publish lineups", hint: "Mark a lineup as published or back to draft" },
  { id: "event:set-leader", label: "Set the worship leader", hint: "Choose who leads each service" },
  { id: "event:create", label: "Create services", hint: "Add Sundays, Sambang Gabi nights and special services" },
  { id: "slides:toggle", label: "Mark slides ready", hint: "For the media team's lyric slides" },
  { id: "songs:edit", label: "Edit the song library", hint: "Lyrics, chord charts and default keys" },
  { id: "songs:delete", label: "Delete songs", hint: "Remove songs from the library" },
  { id: "availability:self", label: "Set own availability", hint: "Answer Available / Maybe / Can't make it" },
  { id: "availability:summary", label: "See team availability", hint: "Who can serve at each service" },
  { id: "users:manage", label: "Manage team, roles & service types", hint: "Add people, reset PINs, edit roles and service types" },
] as const;

export type Permission = (typeof PERMISSION_LIST)[number]["id"];
export const PERMISSION_IDS = PERMISSION_LIST.map((p) => p.id) as [Permission, ...Permission[]];

export const ROLE_COLORS = ["gold", "blue", "purple", "green", "rose", "slate"] as const;
export type RoleColor = (typeof ROLE_COLORS)[number];

export interface RoleDef {
  id: Role;
  label: string;
  color: RoleColor;
  permissions: Permission[];
  /** Shown as a card on the "What is your role?" sign-in screen. */
  showOnLogin: boolean;
}

/** The roles every installation starts with (and falls back to if the Roles tab is missing a row). */
export const DEFAULT_ROLES: RoleDef[] = [
  {
    id: "worship_leader",
    label: "Worship Leader",
    color: "gold",
    showOnLogin: true,
    permissions: [
      "lineup:edit",
      "event:publish",
      "event:set-leader",
      "event:create",
      "slides:toggle",
      "songs:edit",
      "availability:self",
      "availability:summary",
    ],
  },
  { id: "musician", label: "Musician", color: "blue", showOnLogin: true, permissions: ["availability:self"] },
  { id: "media", label: "Media", color: "purple", showOnLogin: true, permissions: ["slides:toggle", "songs:edit", "availability:self"] },
  { id: ADMIN_ROLE, label: "Admin", color: "slate", showOnLogin: false, permissions: [...PERMISSION_IDS] },
];

/**
 * Permissions for a role. The admin role always has every permission, so an
 * admin can never lock everyone out by editing roles.
 */
export function permissionsFor(roleId: Role, roles: RoleDef[]): Permission[] {
  if (roleId === ADMIN_ROLE) return [...PERMISSION_IDS];
  return roles.find((r) => r.id === roleId)?.permissions ?? [];
}

export function can(user: { permissions: readonly string[] } | null | undefined, permission: Permission): boolean {
  return Boolean(user?.permissions.includes(permission));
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
