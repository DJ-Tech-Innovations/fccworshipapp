"use server";

import { after } from "next/server";
import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { can, ForbiddenError } from "@/lib/auth/permissions";
import { SAMBANG_GABI_END_DAY, SAMBANG_GABI_START_DAY } from "@/lib/constants";
import {
  addMissingSongs,
  getEvent,
  getEvents,
  getServiceTypes,
  updateEventSlots,
  NotFoundError,
  createEvents,
  type CreateEventsResult,
  saveSlots,
  setEventStatus,
  setSlidesReady,
  setWorshipLeader,
} from "@/lib/db";
import type { NewEventInput } from "@/lib/db/append";
import { findServiceType } from "@/lib/service-types";
import { allSundaysOfYear, todayManila, toIsoDate } from "@/lib/time";
import {
  createEventsSchema,
  editSlotsSchema,
  saveLineupSchema,
  setLeaderSchema,
  setStatusSchema,
  slidesReadySchema,
} from "@/lib/validation";

/** Services whose date has passed (Asia/Manila) are done and locked. */
async function assertNotDone(eventId: string) {
  const event = await getEvent(eventId);
  if (!event) throw new NotFoundError("That service no longer exists in the sheet.");
  if (event.date < todayManila()) throw new ForbiddenError(`${event.title} is already done, so its lineup can't be changed.`);
}

export async function saveLineupAction(input: unknown): Promise<ActionResult<{ changedSlots: number[]; status: "draft" | "published" }>> {
  return runAction(async () => {
    const user = await authorize("lineup:edit");
    const data = saveLineupSchema.parse(input);
    if (data.publish && !can(user, "event:publish")) throw new ForbiddenError();
    await assertNotDone(data.eventId);

    const result = await saveSlots(data.eventId, data.slots, user.name);
    let status = result.status ?? "draft";
    if (data.worshipLeader && data.worshipLeader.value.trim() !== data.worshipLeader.expected.trim()) {
      await setWorshipLeader(data.eventId, data.worshipLeader.value, data.worshipLeader.expected);
    }
    if (data.publish && status !== "published") {
      await setEventStatus(data.eventId, "published");
      status = "published";
    }

    const titles = data.slots
      .filter((s) => s.values.song_title.trim())
      .map((s) => ({ title: s.values.song_title, artist: s.values.artist_version, defaultKey: s.values.key }));
    after(() => addMissingSongs(titles).catch(() => undefined));

    return { changedSlots: result.changedSlots, status };
  });
}

export async function setEventStatusAction(input: unknown): Promise<ActionResult<{ status: "draft" | "published" }>> {
  return runAction(async () => {
    await authorize("event:publish");
    const { eventId, status } = setStatusSchema.parse(input);
    await assertNotDone(eventId);
    await setEventStatus(eventId, status);
    return { status };
  });
}

export async function setWorshipLeaderAction(input: unknown): Promise<ActionResult<{ status: "draft" | "published" }>> {
  return runAction(async () => {
    await authorize("event:set-leader");
    const { eventId, name, expected } = setLeaderSchema.parse(input);
    await assertNotDone(eventId);
    const { status } = await setWorshipLeader(eventId, name, expected);
    return { status };
  });
}

export async function createEventsAction(input: unknown): Promise<ActionResult<CreateEventsResult>> {
  return runAction(async () => {
    await authorize("event:create");
    const data = createEventsSchema.parse(input);
    let inputs: NewEventInput[];
    switch (data.mode) {
      case "single":
        inputs = [{ date: data.date, eventType: data.eventType, title: data.title }];
        break;
      case "dates":
        inputs = data.dates.map((d) => ({ date: d.date, eventType: data.eventType, title: d.title }));
        break;
      case "special":
        inputs = data.dates.map((date) => ({ date, eventType: "Special", title: data.title }));
        break;
      case "sundays":
        inputs = allSundaysOfYear(data.year).map((date) => ({ date, eventType: "Sunday Service" as const }));
        break;
      case "sundays-month":
        inputs = allSundaysOfYear(data.year)
          .filter((date) => Number(date.slice(5, 7)) === data.month)
          .map((date) => ({ date, eventType: "Sunday Service" as const }));
        break;
      case "sambang-gabi":
        inputs = Array.from({ length: SAMBANG_GABI_END_DAY - SAMBANG_GABI_START_DAY + 1 }, (_, i) => ({
          date: toIsoDate(data.year, 12, SAMBANG_GABI_START_DAY + i),
          eventType: "Sambang Gabi" as const,
        }));
        break;
    }
    // The type must exist; slots come from the form, else from the type's defaults.
    const types = await getServiceTypes();
    for (const i of inputs) {
      const type = findServiceType(types, i.eventType);
      if (!type) throw new NotFoundError(`There's no "${i.eventType}" service type. An admin can add it in Admin → Service types.`);
      i.eventType = type.label;
      i.slots = data.slots ?? type.defaultSlots;
    }
    return createEvents(inputs);
  });
}

/** Adds, removes, renames or reorders a service's song slots (online only). */
export async function updateEventSlotsAction(input: unknown): Promise<ActionResult<{ slots: number }>> {
  return runAction(async () => {
    await authorize("lineup:edit");
    const { eventId, slots } = editSlotsSchema.parse(input);
    await assertNotDone(eventId);
    await updateEventSlots(eventId, slots);
    return { slots: slots.length };
  });
}

export async function setSlidesReadyAction(input: unknown): Promise<ActionResult<{ ready: boolean }>> {
  return runAction(async () => {
    await authorize("slides:toggle");
    const { slotId, ready } = slidesReadySchema.parse(input);
    const owner = (await getEvents()).events.find((e) => e.slots.some((s) => s.id === slotId));
    if (!owner) throw new NotFoundError("That song slot no longer exists in the sheet.");
    await assertNotDone(owner.id);
    await setSlidesReady(slotId, ready);
    return { ready };
  });
}
