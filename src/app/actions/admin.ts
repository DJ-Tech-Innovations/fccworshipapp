"use server";

import bcrypt from "bcryptjs";
import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { ForbiddenError } from "@/lib/auth/permissions";
import { addUser, updateUser } from "@/lib/db";
import { addUserSchema, updateUserSchema } from "@/lib/validation";

const BCRYPT_COST = 12;

export async function addUserAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    await authorize("users:manage");
    const { name, role, secret } = addUserSchema.parse(input);
    const pinHash = await bcrypt.hash(secret, BCRYPT_COST);
    return { id: await addUser({ name, role, pinHash }) };
  });
}

export async function updateUserAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    const admin = await authorize("users:manage");
    const { id, secret, ...patch } = updateUserSchema.parse(input);
    if (id === admin.id && (patch.active === false || (patch.role && patch.role !== "admin"))) {
      throw new ForbiddenError("You can't deactivate yourself or remove your own admin role.");
    }
    await updateUser(id, { ...patch, ...(secret ? { pinHash: await bcrypt.hash(secret, BCRYPT_COST) } : {}) });
    return undefined;
  });
}
