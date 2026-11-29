"use server";

import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { ForbiddenError } from "@/lib/auth/permissions";
import {
  deleteSong,
  getEvent,
  getKeyOptions,
  importSongs,
  importSongsFromTab,
  renameSong,
  renameSongInLineups,
  setAvailability,
  upsertSong,
} from "@/lib/db";
import { can } from "@/lib/auth/permissions";
import type { ImportSummary, TabImportResult } from "@/lib/db";
import { todayManila } from "@/lib/time";
import { availabilitySchema, importSongsSchema, songSchema } from "@/lib/validation";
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

/**
 * Renames a library song. With `updateLineups` (needs lineup editing rights)
 * every lineup that used the old title gets the new one, so the song's
 * history stays together.
 */
export async function renameSongAction(input: unknown): Promise<ActionResult<{ lineups: number }>> {
  return runAction(async () => {
    const user = await authorize("songs:edit");
    const { from, song, updateLineups } = z
      .object({ from: z.string().trim().min(1).max(200), song: songSchema, updateLineups: z.boolean() })
      .parse(input);
    await renameSong(from, song);
    const lineups = updateLineups && can(user, "lineup:edit") ? await renameSongInLineups(from, song.title) : 0;
    return { lineups };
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

/** Bulk import from a CSV / Excel file (the browser reads the file and sends the rows in chunks). */
export async function importSongsAction(input: unknown): Promise<ActionResult<ImportSummary>> {
  return runAction(async () => {
    await authorize("songs:edit");
    const { songs, updateExisting } = importSongsSchema.parse(input);
    return importSongs(songs, { updateExisting, keyOptions: await getKeyOptions() });
  });
}

/** Bulk import from the "Song Import" tab in the spreadsheet. */
export async function importSongsFromTabAction(input: unknown): Promise<ActionResult<TabImportResult>> {
  return runAction(async () => {
    await authorize("songs:edit");
    const { updateExisting } = z.object({ updateExisting: z.boolean() }).parse(input);
    return importSongsFromTab({ updateExisting, keyOptions: await getKeyOptions() });
  });
}
