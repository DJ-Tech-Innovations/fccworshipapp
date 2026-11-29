/**
 * Seeds team members into the "Users" tab with bcrypt-hashed PINs.
 *
 *   npm run seed:users -- scripts/users.json
 *
 * users.json: [{ "name": "Ana", "role": "worship_leader", "pin": "1234" }, ...]
 * Roles: worship_leader | musician | media | admin. PINs are 4–6 digits (or an
 * 8+ character password). Existing users (same name + role) are skipped.
 * PINs are never printed or written anywhere in plain text — delete the JSON
 * file after seeding.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { ensureBootstrapped } from "../src/lib/db/bootstrap";
import { parseUsers } from "../src/lib/db/parse";
import { HEADERS, TABS } from "../src/lib/db/schema";
import { appendRows, readTables } from "../src/lib/db/sheets";
import { rowFromRecord } from "../src/lib/db/table";
import { ROLES } from "../src/lib/constants";
import { secretSchema } from "../src/lib/validation";

const fileSchema = z
  .array(
    z.object({
      name: z.string().trim().min(2).max(80),
      role: z.enum(ROLES),
      pin: secretSchema,
    }),
  )
  .min(1);

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: npm run seed:users -- <path/to/users.json>");
    process.exit(1);
  }
  const parsed = fileSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    // Report which entry is wrong without echoing any PIN.
    for (const issue of parsed.error.issues) console.error(`Entry ${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }

  await ensureBootstrapped();
  const table = (await readTables([TABS.users]))[TABS.users];
  const existing = new Set(parseUsers(table).map((u) => `${u.name.toLowerCase()}|${u.role}`));
  const headers = table.headers.length ? table.headers : [...HEADERS.users];

  const rows = [];
  for (const u of parsed.data) {
    const key = `${u.name.toLowerCase()}|${u.role}`;
    if (existing.has(key)) {
      console.log(`skip   ${u.name} (${u.role}) — already exists`);
      continue;
    }
    existing.add(key);
    const pinHash = await bcrypt.hash(u.pin, 12);
    rows.push(rowFromRecord(headers, { id: randomUUID(), name: u.name, role: u.role, pin_hash: pinHash, active: true }));
    console.log(`add    ${u.name} (${u.role})`);
  }
  await appendRows(TABS.users, rows);
  console.log(`\nDone: ${rows.length} added. Delete ${path} now — it contains plain-text PINs.`);
}

main().catch((err) => {
  console.error("Seeding failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
