import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, PERMISSION_IDS, can, permissionsFor } from "@/lib/auth/permissions";
import { roleIdFromLabel } from "@/lib/constants";
import { parseRoles, parseUsers } from "@/lib/db/parse";
import { HEADERS } from "@/lib/db/schema";
import { toTable } from "@/lib/db/table";

describe("roles", () => {
  it("turns names into ids", () => {
    expect(roleIdFromLabel("Sound Tech")).toBe("sound_tech");
    expect(roleIdFromLabel("  Choir / Back-up Singers ")).toBe("choir_back_up_singers");
    expect(roleIdFromLabel("2nd Keys")).toBe("r_2nd_keys");
  });

  it("reads custom roles and keeps the built-in ones", () => {
    const roles = parseRoles(
      toTable("Roles", [
        [...HEADERS.roles],
        ["sound_tech", "Sound Tech", "green", "availability:self, slides:toggle, not-a-permission", "TRUE"],
        ["musician", "Band", "blue", "availability:self, lineup:edit", "FALSE"],
      ]),
    );
    const sound = roles.find((r) => r.id === "sound_tech")!;
    expect(sound).toEqual({
      id: "sound_tech",
      label: "Sound Tech",
      color: "green",
      permissions: ["availability:self", "slides:toggle"],
      showOnLogin: true,
    });
    expect(roles.find((r) => r.id === "musician")).toMatchObject({
      label: "Band",
      showOnLogin: false,
      permissions: ["availability:self", "lineup:edit"],
    });
    // Built-ins missing from the tab come from the defaults.
    expect(roles.map((r) => r.id).sort()).toEqual(["admin", "media", "musician", "sound_tech", "worship_leader"]);
  });

  it("falls back to the default roles when the tab is empty", () => {
    expect(parseRoles(toTable("Roles", []))).toEqual(DEFAULT_ROLES);
  });

  it("always gives admin every permission, and unknown roles none", () => {
    const stripped = DEFAULT_ROLES.map((r) => ({ ...r, permissions: [] }));
    expect(permissionsFor("admin", stripped)).toEqual(PERMISSION_IDS);
    expect(permissionsFor("deleted_role", DEFAULT_ROLES)).toEqual([]);
    const wl = { permissions: permissionsFor("worship_leader", DEFAULT_ROLES) };
    expect(can(wl, "lineup:edit")).toBe(true);
    expect(can(wl, "users:manage")).toBe(false);
    expect(can({ permissions: permissionsFor("musician", DEFAULT_ROLES) }, "lineup:edit")).toBe(false);
  });

  it("accepts users with custom roles", () => {
    const users = parseUsers(
      toTable("Users", [
        [...HEADERS.users],
        ["u1", "Ana", "sound_tech", "$2b$hash", "TRUE"],
        ["u2", "Ben", "Worship Leader", "$2b$hash", ""],
      ]),
    );
    expect(users.map((u) => [u.name, u.role, u.active])).toEqual([
      ["Ana", "sound_tech", true],
      ["Ben", "worship_leader", true],
    ]);
  });
});
