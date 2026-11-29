import { describe, expect, it } from "vitest";
import type { EventWithSlots } from "@/lib/db/types";
import { buildReminder, recipientsFor, reminderDate, reminderKey, type StoredSubscription } from "@/lib/reminders";

const slot = (n: number, song_title: string) => ({
  id: `s${n}`,
  eventId: "e1",
  slotOrder: n,
  slot: `Song ${n}`,
  song_title,
  artist_version: "",
  key: "",
  song_leader: "",
  link: "",
  notes: "",
  submitted_by: "",
  slidesReady: false,
  updatedAt: "",
});

const event: EventWithSlots = {
  id: "e1",
  date: "2026-12-06",
  year: 2026,
  month: 12,
  eventType: "Sunday Service",
  title: "Sunday Service",
  worshipLeader: "Ana",
  status: "published",
  updatedAt: "",
  slots: [slot(1, "Way Maker"), slot(2, "Goodness of God"), slot(3, "Emmanuel"), slot(4, "")],
};

describe("reminders", () => {
  it("targets tomorrow in the evening and today in the morning", () => {
    expect(reminderDate("eve", "2026-12-31")).toBe("2027-01-01");
    expect(reminderDate("morning", "2026-12-31")).toBe("2026-12-31");
    expect(reminderKey("e1", "eve", "2026-12-06")).toBe("e1:eve:2026-12-06");
  });

  it("builds a short notification with leader and songs", () => {
    const r = buildReminder(event, "eve");
    expect(r.title).toBe("Tomorrow: Sunday Service");
    expect(r.body).toContain("WL Ana");
    expect(r.body).toContain("Way Maker, Goodness of God +1 more");
    expect(r.url).toBe("/events/e1");
    expect(buildReminder({ ...event, slots: [], worshipLeader: "" }, "morning")).toMatchObject({
      title: "Today: Sunday Service",
      body: expect.stringContaining("Lineup coming soon"),
    });
  });

  it("skips inactive members, people who can't make it, and duplicate phones", () => {
    const sub = (id: string, userId: string, endpoint = `https://push/${id}`): StoredSubscription => ({
      id,
      userId,
      endpoint,
      p256dh: "k",
      auth: "a",
    });
    const subs = [sub("1", "ana"), sub("2", "ben"), sub("3", "cy"), sub("4", "ana", "https://push/1"), sub("5", "dee")];
    const users = [
      { id: "ana", active: true },
      { id: "ben", active: true },
      { id: "cy", active: false },
      { id: "dee", active: true },
    ];
    const availability = [
      { eventId: "e1", userId: "ben", status: "unavailable" as const },
      { eventId: "e2", userId: "dee", status: "unavailable" as const },
    ];
    expect(recipientsFor("e1", subs, users, availability).map((s) => s.id)).toEqual(["1", "5"]);
  });
});
