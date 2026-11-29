import { type NextRequest, NextResponse } from "next/server";

/**
 * Optimistic auth gate: bounces requests without a session cookie to /login.
 * The real check (cookie decryption + active user) happens on the server in
 * the data access layer for every page, action and API route.
 */
const SESSION_COOKIE = "pw_session";
// /api/cron is called by Vercel's scheduler (no session); it checks CRON_SECRET itself.
const PUBLIC_PREFIXES = ["/login", "/offline", "/api/cron"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Everything except static assets, the service worker, manifest, icons and the logo.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|brand/|icon.png|apple-touch-icon.png|robots.txt).*)",
  ],
};
