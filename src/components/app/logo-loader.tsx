import Image from "next/image";
import { CHURCH_NAME, LOGO_SRC } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * Full-screen launch / loading screen: the church logo inside a gold ring
 * that sweeps around it, on the same navy as the installed app's splash
 * screen, so opening the app flows straight into it.
 *
 * Pure CSS animation (no JS), so it shows before the app has loaded. The
 * content fades in after a short delay, so quick loads don't flash it.
 */
export function LogoLoader({ message = "Getting things ready…", className }: { message?: string; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "pt-safe pb-safe fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-navy px-6 text-white",
        className,
      )}
    >
      {/* Soft gold light behind the logo */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_32%_at_50%_42%,rgb(201_162_39/0.12),transparent_70%)]"
      />

      <div className="loader-in relative flex flex-col items-center text-center">
        <div className="relative size-36 sm:size-44">
          {/* Ring: faint track + gold arc that sweeps around */}
          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
            <circle cx="50" cy="50" r="47" fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="1.5" />
            <g className="loader-spin">
              <circle
                cx="50"
                cy="50"
                r="47"
                fill="none"
                stroke="var(--gold)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="70 225.3"
              />
            </g>
          </svg>
          {/* Logo */}
          <span className="loader-breathe absolute inset-[11%] overflow-hidden rounded-full bg-navy shadow-[0_12px_40px_rgb(0_0_0/0.35)] ring-1 ring-white/10">
            <Image src={LOGO_SRC} alt="" fill priority unoptimized sizes="176px" className="object-contain" />
          </span>
        </div>

        <p className="mt-9 text-[0.6875rem] font-semibold tracking-[0.32em] text-gold uppercase">Praise &amp; Worship</p>
        <p className="mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">{CHURCH_NAME}</p>
        <p className="mt-6 flex items-center gap-2 text-sm text-white/70">
          <span className="loader-dots inline-flex gap-1" aria-hidden>
            <span className="size-1 rounded-full bg-gold" />
            <span className="size-1 rounded-full bg-gold" />
            <span className="size-1 rounded-full bg-gold" />
          </span>
          {message}
        </p>
      </div>
    </div>
  );
}
