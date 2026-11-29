import { type RoleDef } from "../auth/permissions";
import { quoteSheet } from "./a1";
import { ensureBootstrapped } from "./bootstrap";
import { invalidate, TAGS } from "./cache";
import { appendRows, batchUpdate, batchWriteValues, deleteRows, getSheetProps, readTables } from "./sheets";
import { quoteSheet as q } from "./a1";
import { HEADERS, TABS } from "./schema";
import { rowFromRecord, str } from "./table";
import { NotFoundError } from "./types";

const toRecord = (r: RoleDef) => ({
  id: r.id,
  label: r.label.trim(),
  color: r.color,
  permissions: r.permissions.join(", "),
  show_on_login: r.showOnLogin,
});

async function rolesTable() {
  await ensureBootstrapped();
  return (await readTables([TABS.roles]))[TABS.roles];
}

/** Adds a role or updates the one with the same id. */
export async function upsertRole(role: RoleDef): Promise<"created" | "updated"> {
  const t = await rolesTable();
  const headers = t.headers.length ? t.headers : [...HEADERS.roles];
  const row = t.rows.find((r) => str(t, r, "id") === role.id);
  if (row) {
    await batchWriteValues([{ range: `${quoteSheet(TABS.roles)}!A${row.sheetRow}`, values: [rowFromRecord(headers, toRecord(role))] }]);
  } else {
    await appendRows(TABS.roles, [rowFromRecord(headers, toRecord(role))]);
  }
  invalidate(TAGS.roles);
  return row ? "updated" : "created";
}

export async function deleteRole(id: string): Promise<void> {
  const t = await rolesTable();
  const rows = t.rows.filter((r) => str(t, r, "id") === id).map((r) => r.sheetRow);
  if (rows.length === 0) throw new NotFoundError("Role not found.");
  await deleteRows(TABS.roles, rows);
  invalidate(TAGS.roles);
}

/**
 * Points the Users "role" column dropdown at the role ids in the hidden Roles
 * tab, so roles created or deleted in the app appear in the sheet's dropdown
 * automatically (instead of a fixed list that flags new roles as "Invalid").
 */
export async function syncUsersRoleDropdown(): Promise<void> {
  const [props, tables] = await Promise.all([getSheetProps(), readTables([TABS.users])]);
  const users = props[TABS.users];
  const roleCol = tables[TABS.users].idx.role;
  if (!users || roleCol === undefined || !props[TABS.roles]) return;
  await batchUpdate([
    {
      setDataValidation: {
        range: {
          sheetId: users.sheetId,
          startRowIndex: 1,
          endRowIndex: users.rowCount,
          startColumnIndex: roleCol,
          endColumnIndex: roleCol + 1,
        },
        rule: {
          condition: { type: "ONE_OF_RANGE", values: [{ userEnteredValue: `=${q(TABS.roles)}!$A$2:$A` }] },
          strict: true,
          showCustomUi: true,
        },
      },
    },
  ]);
}
