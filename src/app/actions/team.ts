"use server";

import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { ForbiddenError } from "@/lib/auth/permissions";
import { deleteSong, getEvent, setAvailability, upsertSong } from "@/lib/db";
import { todayManila } from "@/lib/time";
import { availabilitySchema, songSchema } from "@/lib/validation";
import { z } from "zod";

export async function setAvailabilityAction(input: unknown): Promise<ActionResult<{ status: string }>> {
  return runAction(async () => {
    const user = await authorize("availability:self");
    const data = availabilitySchema.parse(input);
    const event = await getEvent(data.eventId);
    if (!event) throw new ForbiddenError("That service no longer exists.");
    if (event.date < todayManila()) throw new ForbiddenError("That service has already happened.");
    await setAvailability({ eventId: data.eventId, userId: user.id, status: data.status, note: data.note });
    return { status: data.status };
  });
}

/** Adds or edits a library song (Worship Leaders, Media for lyrics, Admin). */
export async function saveSongAction(input: unknown): Promise<ActionResult<{ result: string }>> {
  return runAction(async () => {
    await authorize("songs:edit");
    const song = songSchema.parse(input);
    return { result: await upsertSong(song) };
  });
}

export async function deleteSongAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    await authorize("songs:delete");
    const { title } = z.object({ title: z.string().trim().min(1).max(200) }).parse(input);
    await deleteSong(title);
    return undefined;
  });
}
