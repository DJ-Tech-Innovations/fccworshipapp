/** Key and chord transposition helpers. */

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_INDEX: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

/** Major keys conventionally written with flats (minor keys: relative major). */
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1]); // F Bb Eb Ab Db (F# preferred over Gb)

export interface ParsedKey {
  root: string;
  index: number;
  minor: boolean;
}

export function parseKey(key: string): ParsedKey | null {
  const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*(m|min|minor)?\s*$/.exec(key);
  if (!m) return null;
  const root = m[1].toUpperCase() + m[2].replace("♯", "#").replace("♭", "b");
  const index = NOTE_INDEX[root];
  if (index === undefined) return null;
  return { root, index, minor: Boolean(m[3]) };
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function prefersFlats(key: ParsedKey): boolean {
  const majorIndex = key.minor ? mod12(key.index + 3) : key.index;
  return FLAT_MAJOR.has(majorIndex);
}

export function noteName(index: number, flats: boolean): string {
  return (flats ? FLATS : SHARPS)[mod12(index)];
}

/** "G" +2 → "A", "Em" +1 → "Fm", "F" +1 → "F#"/"Gb" chosen by key signature. */
export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key);
  if (!k) return key;
  const index = mod12(k.index + semitones);
  const target = { root: "", index, minor: k.minor };
  const name = noteName(index, prefersFlats(target));
  return `${name}${k.minor ? "m" : ""}`;
}

const CHORD_RE = /^([A-G][#b]?)([^/\s]*)(?:\/([A-G][#b]?))?$/;

export function isChord(token: string): boolean {
  return CHORD_RE.test(token.trim());
}

/** Transposes a chord symbol, keeping its quality and slash bass: "C#m7/G#" +1 → "Dm7/A". */
export function transposeChord(chord: string, semitones: number, flats: boolean): string {
  const m = CHORD_RE.exec(chord.trim());
  if (!m) return chord;
  const root = NOTE_INDEX[m[1]];
  if (root === undefined) return chord;
  const bass = m[3] !== undefined ? NOTE_INDEX[m[3]] : undefined;
  const out = noteName(root + semitones, flats) + m[2];
  return bass === undefined ? out : `${out}/${noteName(bass + semitones, flats)}`;
}

/** Semitones from one key to another (−5…+6, the shortest way). */
export function semitonesBetween(from: string, to: string): number {
  const a = parseKey(from);
  const b = parseKey(to);
  if (!a || !b) return 0;
  const d = mod12(b.index - a.index);
  return d > 6 ? d - 12 : d;
}

const OPEN_MAJOR = ["G", "C", "D", "A", "E"];
const OPEN_MINOR = ["Em", "Am", "Dm"];

/** Capo suggestions for playing in `key` with easy open-chord shapes. */
export function capoHints(key: string, max = 2): { capo: number; shapes: string }[] {
  const k = parseKey(key);
  if (!k) return [];
  const shapes = k.minor ? OPEN_MINOR : OPEN_MAJOR;
  const out: { capo: number; shapes: string }[] = [];
  for (let capo = 0; capo <= 7 && out.length < max; capo++) {
    const shapeIndex = mod12(k.index - capo);
    const match = shapes.find((s) => parseKey(s)?.index === shapeIndex);
    if (match) out.push({ capo, shapes: match });
  }
  return out;
}

export function formatSemitones(n: number): string {
  if (n === 0) return "Original";
  return `${n > 0 ? "+" : "−"}${Math.abs(n)} semitone${Math.abs(n) === 1 ? "" : "s"}`;
}
