import { describe, expect, it } from "vitest";
import { lineupDefaults, matchKey, parseCsv, rowsToSongs, templateCsv } from "@/lib/song-import";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, line breaks in cells and a BOM", () => {
    const csv = '﻿title,lyrics\r\n"Way Maker","Line 1\nLine ""2"""\r\nGoodness,\r\n';
    expect(parseCsv(csv)).toEqual([
      ["title", "lyrics"],
      ["Way Maker", 'Line 1\nLine "2"'],
      ["Goodness", ""],
    ]);
  });
  it("detects semicolon and tab separators", () => {
    expect(parseCsv("title;artist\nA;B")).toEqual([
      ["title", "artist"],
      ["A", "B"],
    ]);
    expect(parseCsv("title\tartist\nA\tB")).toEqual([
      ["title", "artist"],
      ["A", "B"],
    ]);
  });
});

describe("rowsToSongs", () => {
  it("maps library and friendly headings", () => {
    const r = rowsToSongs([
      ["Song Title", "Artist / Version", "Key", "Link", "Notes"],
      ["Way Maker", "Sinach", "E", "https://x", "ignored"],
    ]);
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      { row: 2, song: { title: "Way Maker", artist: "Sinach", defaultKey: "E", chordsUrl: "https://x", lyrics: "", chordpro: "" } },
    ]);
  });
  it("reads its own template", () => {
    const r = rowsToSongs(parseCsv(templateCsv()));
    expect(r.rows[0].song.title).toBe("Way Maker");
    expect(r.rows[0].song.lyrics).toContain("\n");
  });
  it("skips untitled rows and combines duplicate titles", () => {
    const r = rowsToSongs([
      ["title", "artist", "default_key"],
      ["Goodness of God", "", "A"],
      ["", "Someone", ""],
      ["goodness of god", "Bethel", ""],
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].song).toMatchObject({ title: "Goodness of God", artist: "Bethel", defaultKey: "A" });
    expect(r.problems.map((p) => p.row)).toEqual([3, 4]);
  });
  it("needs a title column", () => {
    const r = rowsToSongs([["artist"], ["X"]]);
    expect(r.rows).toEqual([]);
    expect(r.problems[0].message).toMatch(/title/);
  });
});

describe("defaults", () => {
  it("matches keys to the sheet's list", () => {
    expect(matchKey("bb", ["A", "Bb"])).toBe("Bb");
    expect(matchKey("H", ["A"])).toBe("H");
  });
  it("uses the most recent artist and most used key from lineups", () => {
    const d = lineupDefaults([
      { song_title: "Song", artist_version: "Old", key: "G", updatedAt: "2025-01-01" },
      { song_title: "Song", artist_version: "New", key: "A", updatedAt: "2026-01-01" },
      { song_title: "song", artist_version: "", key: "G", updatedAt: "2025-06-01" },
    ]);
    expect(d.get("song")).toEqual({ artist: "New", key: "G" });
  });
});
