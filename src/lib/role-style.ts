import type { RoleColor } from "./auth/permissions";

/** Badge/card colours per role colour (all pairs meet WCAG AA in light and dark). */
export const ROLE_TONE: Record<RoleColor, string> = {
  gold: "bg-role-wl text-role-wl-foreground",
  blue: "bg-role-musician text-role-musician-foreground",
  purple: "bg-role-media text-role-media-foreground",
  green: "bg-success/12 text-success",
  rose: "bg-destructive/10 text-destructive",
  slate: "bg-secondary text-secondary-foreground",
};

export const ROLE_COLOR_LABELS: Record<RoleColor, string> = {
  gold: "Gold",
  blue: "Blue",
  purple: "Purple",
  green: "Green",
  rose: "Rose",
  slate: "Slate",
};
