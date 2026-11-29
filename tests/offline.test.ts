import { describe, expect, it } from "vitest";
import {
  applyToAvailability,
  applyToEvents,
  applyToSongs,
  enqueue,
  type EventsData,
  type OutboxItem,
  rebaseLineup,
} from "@/lib/offline/ops";
import { SLOT_NAMES } from "@/lib/constants";
import type { SlotValues } from "@/lib/db/types";

const empty: SlotValues = { song_title: "", artist_version: "", key: "", song_leader: "", link: "", notes: "", submitted_by: "" };
const values = (title: string, key = "G") => ({ song_title: title, artist_version: "", key, song_leader: "", link: "", notes: "" });

function base(): EventsData {
  return {
    today: "2026-12-01",
    fetchedAt: 0,
    events: [
      {
        id: "e1",
        date: "2026-12-14",
        year: 2026,
        month: 12,
        eventType: "Sambang Gabi",
        title: "Night 1",
        worshipLeader: "",
        status: "draft",
        updatedAt: "",
        slots: SLOT_NAMES.map((slot, i) => ({
          ...empty,
          id: `s${i + 1}`,
          eventId: "e1",
          slotOrder: i + 1,
          slot,
          slidesReady: false,
          updatedAt: "",
        })),
      },
    ],
  };
}

let n = 0;
const item = (op: OutboxItem["op"]): OutboxItem => ({ id: `i${++n}`, op, label: "x", createdAt: n });

describe("offline outbox", () => {
  it("merges lineup edits for the same service and keeps the sheet's original expected values", () => {
    let q: OutboxItem[] = [];
    q = enqueue(
      q,
      item({
        kind: "lineup",
        eventId: "e1",
        submittedBy: "Ana",
        slots: [{ slotOrder: 1, values: values("Way Maker"), expected: empty }],
        leader: { value: "Ana", expected: "" },
      }),
    );
    const afterFirst = { ...empty, song_title: "Way Maker", key: "G", submitted_by: "Ana" };
    q = enqueue(
      q,
      item({
        kind: "lineup",
        eventId: "e1",
        submittedBy: "Ana",
        slots: [
          { slotOrder: 1, values: values("Goodness of God", "A"), expected: afterFirst },
          { slotOrder: 2, values: values("Holy"), expected: empty },
        ],
        leader: { value: "Ben", expected: "Ana" },
        publish: true,
      }),
    );
    expect(q).toHaveLength(1);
    const op = q[0].op;
    if (op.kind !== "lineup") throw new Error("kind");
    expect(op.slots.map((s) => [s.values.song_title, s.expected.song_title])).toEqual([
      ["Goodness of God", ""],
      ["Holy", ""],
    ]);
    expect(op.leader).toEqual({ value: "Ben", expected: "" });
    expect(op.publish).toBe(true);
  });

  it("replaces repeated availability and slides changes", () => {
    let q: OutboxItem[] = [];
    q = enqueue(q, item({ kind: "availability", eventId: "e1", userId: "u1", status: "maybe", note: "" }));
    q = enqueue(q, item({ kind: "availability", eventId: "e1", userId: "u1", status: "available", note: "" }));
    q = enqueue(q, item({ kind: "slides", eventId: "e1", slotId: "s1", ready: true }));
    q = enqueue(q, item({ kind: "slides", eventId: "e1", slotId: "s1", ready: false }));
    expect(q.map((i) => i.op)).toEqual([
      { kind: "availability", eventId: "e1", userId: "u1", status: "available", note: "" },
      { kind: "slides", eventId: "e1", slotId: "s1", ready: false },
    ]);
  });

  it("shows queued changes on top of the last synced data", () => {
    const q = [
      item({
        kind: "lineup",
        eventId: "e1",
        submittedBy: "Ana",
        slots: [{ slotOrder: 1, values: values("Way Maker"), expected: empty }],
        leader: { value: "Ana", expected: "" },
        publish: true,
      }),
      item({ kind: "slides", eventId: "e1", slotId: "s1", ready: true }),
    ];
    const out = applyToEvents(base(), q).events[0];
    expect(out.worshipLeader).toBe("Ana");
    expect(out.status).toBe("published");
    expect(out.slots[0]).toMatchObject({ song_title: "Way Maker", key: "G", submitted_by: "Ana", slidesReady: true });
    expect(out.slots[1].song_title).toBe("");
  });

  it("applies availability for me in my list and the team summary", () => {
    const out = applyToAvailability({ mine: [], team: { users: [{ id: "u1", name: "Ana", role: "musician" }], byEvent: {} } }, [
      item({ kind: "availability", eventId: "e1", userId: "u1", status: "unavailable", note: "" }),
    ]);
    expect(out.mine[0].status).toBe("unavailable");
    expect(out.team?.byEvent.e1[0].status).toBe("unavailable");
  });

  it("adds and edits library songs", () => {
    const songs = applyToSongs(
      [{ title: "Holy", artist: "", defaultKey: "", chordsUrl: "", lyrics: "", chordpro: "" }],
      [
        item({ kind: "song", song: { title: "holy", artist: "", defaultKey: "D", chordsUrl: "", lyrics: "Holy holy", chordpro: "" } }),
        item({ kind: "song", song: { title: "Amazing Grace", artist: "", defaultKey: "G", chordsUrl: "", lyrics: "", chordpro: "" } }),
      ],
    );
    expect(songs.map((s) => [s.title, s.lyrics])).toEqual([
      ["Amazing Grace", ""],
      ["Holy", "Holy holy"],
    ]);
  });

  it('rebases a conflicting lineup onto the sheet\'s current values for "Keep mine"', () => {
    const sheet = base();
    sheet.events[0].slots[0].song_title = "Changed in Sheets";
    sheet.events[0].worshipLeader = "Director";
    const conflicted: OutboxItem = {
      ...item({
        kind: "lineup",
        eventId: "e1",
        submittedBy: "Ana",
        slots: [{ slotOrder: 1, values: values("Mine"), expected: empty }],
        leader: { value: "Ana", expected: "" },
      }),
      error: { code: "conflict", message: "Someone else edited this" },
    };
    const rebased = rebaseLineup(conflicted, sheet);
    expect(rebased.error).toBeUndefined();
    if (rebased.op.kind !== "lineup") throw new Error("kind");
    expect(rebased.op.slots[0].expected.song_title).toBe("Changed in Sheets");
    expect(rebased.op.slots[0].values.song_title).toBe("Mine");
    expect(rebased.op.leader).toEqual({ value: "Ana", expected: "Director" });
  });
});
