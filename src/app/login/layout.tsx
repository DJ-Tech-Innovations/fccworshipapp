import { BrandMark } from "@/components/brand";
import { APP_NAME } from "@/lib/constants";

export default function LoginLayout({ children }: LayoutProps<"/login">) {
  return (
    <div className="pt-safe pb-safe relative flex min-h-dvh flex-col items-center px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-navy to-transparent opacity-95 dark:opacity-60"
      />
      <header className="relative z-10 flex flex-col items-center gap-3 pt-12 pb-8 text-center text-white">
        <BrandMark className="size-14" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{APP_NAME}</h1>
          <p className="text-sm text-white/80">Praise &amp; Worship team lineups</p>
        </div>
      </header>
      <main className="relative z-10 w-full max-w-md flex-1 pb-10">{children}</main>
    </div>
  );
}
