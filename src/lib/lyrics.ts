/** Splits lyrics into presentation slides on blank lines. ChordPro chords are stripped. */
export function splitSlides(lyrics: string): string[] {
  return lyrics
    .replace(/\r\n/g, "\n")
    .replace(/\[[^\]]*\]/g, "")
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !/^\{.*\}$/.test(l))
        .join("\n"),
    )
    .filter(Boolean);
}

/** Lyrics text from a ChordPro chart, for songs that only have a chart. */
export function lyricsFromChordPro(chordpro: string): string {
  return chordpro
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => !/^\s*\{.*\}\s*$/.test(l))
    .map((l) =>
      l
        .replace(/\[[^\]]*\]/g, "")
        .replace(/\s{2,}/g, " ")
        .trimEnd(),
    )
    .join("\n");
}
