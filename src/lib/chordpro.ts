import { isChord, transposeChord } from "./music";

/** Minimal ChordPro parser: [C]inline chords, directives, chorus/verse sections, comments. */

export interface ChordSegment {
  chord: string | null;
  text: string;
}

export type ChordLine = { kind: "lyrics"; segments: ChordSegment[] } | { kind: "comment"; text: string } | { kind: "empty" };

export interface ChordSection {
  label: string | null;
  chorus: boolean;
  lines: ChordLine[];
}

export interface ChordSheet {
  title: string | null;
  artist: string | null;
  key: string | null;
  sections: ChordSection[];
}

const DIRECTIVE_RE = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i;

function parseLine(line: string): ChordLine {
  if (!line.trim()) return { kind: "empty" };
  const segments: ChordSegment[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  let pending: string | null = null;
  for (const m of line.matchAll(re)) {
    const before = line.slice(last, m.index);
    if (before || pending !== null) segments.push({ chord: pending, text: before });
    pending = m[1].trim();
    last = (m.index ?? 0) + m[0].length;
  }
  const rest = line.slice(last);
  if (rest || pending !== null) segments.push({ chord: pending, text: rest });
  if (segments.length && segments[0].chord === null && segments[0].text === "") segments.shift();
  return { kind: "lyrics", segments };
}

export function parseChordPro(source: string): ChordSheet {
  const sheet: ChordSheet = { title: null, artist: null, key: null, sections: [] };
  let section: ChordSection = { label: null, chorus: false, lines: [] };
  const push = () => {
    if (section.lines.some((l) => l.kind !== "empty") || section.label) sheet.sections.push(section);
  };

  for (const raw of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const d = DIRECTIVE_RE.exec(line.trim());
    if (d) {
      const name = d[1].toLowerCase();
      const value = d[2] ?? "";
      if (name === "title" || name === "t") sheet.title = value;
      else if (name === "artist" || name === "subtitle" || name === "st") sheet.artist ??= value;
      else if (name === "key") sheet.key = value;
      else if (["comment", "c", "comment_italic", "ci"].includes(name)) section.lines.push({ kind: "comment", text: value });
      else if (name.startsWith("start_of_") || ["soc", "sov", "sob"].includes(name)) {
        push();
        const kind = name === "soc" ? "chorus" : name === "sov" ? "verse" : name === "sob" ? "bridge" : name.slice(9);
        section = { label: value || kind[0].toUpperCase() + kind.slice(1), chorus: kind === "chorus", lines: [] };
      } else if (name.startsWith("end_of_") || ["eoc", "eov", "eob"].includes(name)) {
        push();
        section = { label: null, chorus: false, lines: [] };
      }
      continue;
    }
    if (line.trim() === "" && section.lines.length && section.lines.at(-1)?.kind !== "empty" && !section.label) {
      push();
      section = { label: null, chorus: false, lines: [] };
      continue;
    }
    section.lines.push(parseLine(line));
  }
  push();
  return sheet;
}

export function transposeSheet(sheet: ChordSheet, semitones: number, flats: boolean): ChordSheet {
  if (semitones === 0) return sheet;
  return {
    ...sheet,
    sections: sheet.sections.map((s) => ({
      ...s,
      lines: s.lines.map((l) =>
        l.kind !== "lyrics"
          ? l
          : {
              kind: "lyrics" as const,
              segments: l.segments.map((seg) => ({
                ...seg,
                chord: seg.chord && isChord(seg.chord) ? transposeChord(seg.chord, semitones, flats) : seg.chord,
              })),
            },
      ),
    })),
  };
}
