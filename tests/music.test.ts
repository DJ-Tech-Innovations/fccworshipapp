import { describe, expect, it } from "vitest";
import { parseChordPro, transposeSheet } from "@/lib/chordpro";
import { splitSlides } from "@/lib/lyrics";
import { capoHints, semitonesBetween, transposeChord, transposeKey } from "@/lib/music";

describe("transpose", () => {
  it("transposes keys using the right accidentals", () => {
    expect(transposeKey("G", 2)).toBe("A");
    expect(transposeKey("E", 1)).toBe("F");
    expect(transposeKey("F", 1)).toBe("F#");
    expect(transposeKey("C", 3)).toBe("Eb");
    expect(transposeKey("C", 10)).toBe("Bb");
    expect(transposeKey("Em", 2)).toBe("F#m");
    expect(transposeKey("Am", -2)).toBe("Gm");
    expect(transposeKey("D", -12)).toBe("D");
    expect(transposeKey("not a key", 2)).toBe("not a key");
  });

  it("transposes chords with qualities and slash basses", () => {
    expect(transposeChord("C#m7/G#", 1, false)).toBe("Dm7/A");
    expect(transposeChord("Gsus4", 3, true)).toBe("Bbsus4");
    expect(transposeChord("D/F#", -2, false)).toBe("C/E");
  });

  it("measures the shortest distance between keys", () => {
    expect(semitonesBetween("G", "A")).toBe(2);
    expect(semitonesBetween("A", "G")).toBe(-2);
    expect(semitonesBetween("C", "F#")).toBe(6);
  });

  it("suggests capo positions with open shapes", () => {
    expect(capoHints("A")[0]).toEqual({ capo: 0, shapes: "A" });
    expect(capoHints("Bb")).toEqual([
      { capo: 1, shapes: "A" },
      { capo: 3, shapes: "G" },
    ]);
    expect(capoHints("F#m")[0]).toEqual({ capo: 2, shapes: "Em" });
  });
});

describe("ChordPro", () => {
  const src = `{title: Way Maker}
{key: E}
{start_of_verse}
You [E]are here, [B]moving in our [C#m]midst
{end_of_verse}
{soc}
Way [A]maker, [E]miracle worker
{eoc}`;

  it("parses directives, sections and chord segments", () => {
    const sheet = parseChordPro(src);
    expect(sheet.title).toBe("Way Maker");
    expect(sheet.key).toBe("E");
    expect(sheet.sections.map((s) => [s.label, s.chorus])).toEqual([
      ["Verse", false],
      ["Chorus", true],
    ]);
    const line = sheet.sections[0].lines[0];
    expect(line.kind === "lyrics" && line.segments).toEqual([
      { chord: null, text: "You " },
      { chord: "E", text: "are here, " },
      { chord: "B", text: "moving in our " },
      { chord: "C#m", text: "midst" },
    ]);
  });

  it("transposes every chord in the sheet", () => {
    const up = transposeSheet(parseChordPro(src), 1, false);
    const line = up.sections[1].lines[0];
    expect(line.kind === "lyrics" && line.segments.map((s) => s.chord)).toEqual([null, "A#", "F"]);
  });
});

describe("splitSlides", () => {
  it("splits on blank lines and strips chords", () => {
    expect(splitSlides("[G]Line one\nLine two\n\n\n  Chorus line  \n")).toEqual(["Line one\nLine two", "Chorus line"]);
  });
});
