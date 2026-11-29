"use server";

import bcrypt from "bcryptjs";
import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { ForbiddenError } from "@/lib/auth/permissions";
import { z } from "zod";
import { ADMIN_ROLE, BUILT_IN_ROLES, ROLE_ID_RE, roleIdFromLabel } from "@/lib/constants";
import {
  addUser,
  deleteRole,
  deleteServiceType,
  getEvents,
  getRoles,
  getServiceTypes,
  listUsersWithHash,
  NotFoundError,
  updateUser,
  upsertRole,
  upsertServiceType,
} from "@/lib/db";
import { BUILT_IN_TYPE_LABELS } from "@/lib/service-types";
import { PERMISSION_IDS } from "@/lib/auth/permissions";
import { addUserSchema, roleIdSchema, roleSchema, serviceTypeSchema, updateUserSchema } from "@/lib/validation";

const BCRYPT_COST = 12;

export async function addUserAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    await authorize("users:manage");
    const { name, role, secret } = addUserSchema.parse(input);
    if (!(await getRoles()).some((r) => r.id === role)) throw new NotFoundError("That role no longer exists.");
    const pinHash = await bcrypt.hash(secret, BCRYPT_COST);
    return { id: await addUser({ name, role, pinHash }) };
  });
}

export async function updateUserAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    const admin = await authorize("users:manage");
    const { id, secret, ...patch } = updateUserSchema.parse(input);
    if (patch.role && !(await getRoles()).some((r) => r.id === patch.role)) throw new NotFoundError("That role no longer exists.");
    if (id === admin.id && (patch.active === false || (patch.role && patch.role !== ADMIN_ROLE))) {
      throw new ForbiddenError("You can't deactivate yourself or remove your own admin role.");
    }
    await updateUser(id, { ...patch, ...(secret ? { pinHash: await bcrypt.hash(secret, BCRYPT_COST) } : {}) });
    return undefined;
  });
}

export async function saveRoleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    await authorize("users:manage");
    const data = roleSchema.parse(input);
    const roles = await getRoles();
    const isNew = data.id === "";
    const id = isNew ? roleIdFromLabel(data.label) : data.id;
    if (!ROLE_ID_RE.test(id)) throw new ForbiddenError("Use letters or numbers in the role name.");
    if (isNew && roles.some((r) => r.id === id)) throw new ForbiddenError(`A role called "${data.label}" already exists.`);
    if (!isNew && !roles.some((r) => r.id === id)) throw new NotFoundError("That role no longer exists.");
    await upsertRole({
      id,
      label: data.label,
      color: data.color,
      // The admin role always keeps every permission so nobody gets locked out.
      permissions: id === ADMIN_ROLE ? [...PERMISSION_IDS] : data.permissions,
      showOnLogin: data.showOnLogin,
    });
    return { id };
  });
}

export async function deleteRoleAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    await authorize("users:manage");
    const { id } = z.object({ id: roleIdSchema }).parse(input);
    if ((BUILT_IN_ROLES as readonly string[]).includes(id)) throw new ForbiddenError("Built-in roles can be edited but not deleted.");
    const holders = (await listUsersWithHash()).filter((u) => u.role === id);
    if (holders.length) {
      throw new ForbiddenError(
        `${holders.length} ${holders.length === 1 ? "person still has" : "people still have"} this role. Change their role first.`,
      );
    }
    await deleteRole(id);
    return undefined;
  });
}

export async function saveServiceTypeAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    await authorize("users:manage");
    const data = serviceTypeSchema.parse(input);
    const types = await getServiceTypes();
    const isNew = data.id === "";
    const existing = isNew ? undefined : types.find((t) => t.id === data.id);
    if (!isNew && !existing) throw new NotFoundError("That service type no longer exists.");
    const clash = types.find((t) => t.label.toLowerCase() === data.label.toLowerCase() && t.id !== existing?.id);
    if (clash) throw new ForbiddenError(`A service type called "${data.label}" already exists.`);
    if (existing && existing.label !== data.label) {
      // Services store the type's name, so a name can only change while nothing uses it.
      if (BUILT_IN_TYPE_LABELS.includes(existing.label)) throw new ForbiddenError("Built-in service types can't be renamed.");
      const used = (await getEvents()).events.some((e) => e.eventType === existing.label);
      if (used) throw new ForbiddenError(`"${existing.label}" is already used by services, so it can't be renamed.`);
    }
    const id = existing?.id ?? (roleIdFromLabel(data.label) || `type_${Date.now()}`);
    await upsertServiceType({ id, label: data.label, color: data.color, defaultSlots: data.defaultSlots });
    return { id };
  });
}

export async function deleteServiceTypeAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    await authorize("users:manage");
    const { id } = z.object({ id: z.string().min(1).max(40) }).parse(input);
    const type = (await getServiceTypes()).find((t) => t.id === id);
    if (!type) throw new NotFoundError("That service type no longer exists.");
    if (BUILT_IN_TYPE_LABELS.includes(type.label)) throw new ForbiddenError("Built-in service types can be edited but not deleted.");
    const count = (await getEvents()).events.filter((e) => e.eventType === type.label).length;
    if (count) throw new ForbiddenError(`${count} ${count === 1 ? "service uses" : "services use"} "${type.label}". It can't be deleted.`);
    await deleteServiceType(id);
    return undefined;
  });
}
