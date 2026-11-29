import type { ChordSheet } from "@/lib/chordpro";
import { cn } from "@/lib/utils";

/** Renders a parsed ChordPro sheet with chords above the lyric syllables. */
export function ChordSheetView({ sheet, className }: { sheet: ChordSheet; className?: string }) {
  return (
    <div className={cn("space-y-5 font-mono text-[15px] leading-relaxed md:text-base", className)}>
      {sheet.sections.map((section, si) => (
        <section key={si} className={cn(section.chorus && "border-l-4 border-gold pl-3")}>
          {section.label && <p className="mb-1 font-sans text-xs font-bold tracking-wide text-gold-text uppercase">{section.label}</p>}
          {section.lines.map((line, li) => {
            if (line.kind === "empty") return <div key={li} className="h-3" />;
            if (line.kind === "comment")
              return (
                <p key={li} className="font-sans text-sm text-muted-foreground italic">
                  {line.text}
                </p>
              );
            const hasChords = line.segments.some((s) => s.chord);
            return (
              <div key={li} className="flex flex-wrap items-end">
                {line.segments.map((seg, k) => (
                  <span key={k} className="inline-flex flex-col whitespace-pre">
                    {hasChords && <span className="min-h-[1.4em] pr-1 font-bold text-primary dark:text-gold">{seg.chord ?? " "}</span>}
                    <span>{seg.text || (seg.chord ? " " : "")}</span>
                  </span>
                ))}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
