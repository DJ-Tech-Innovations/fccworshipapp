/// <reference lib="webworker" />
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, type PrecacheEntry, Serwist, StaleWhileRevalidate } from "serwist";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: (PrecacheEntry | string)[] };

const OFFLINE_URL = "/offline";

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Never cache auth, writes or forced refreshes.
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && /^\/api\/(refresh|admin)/.test(url.pathname),
      handler: new NetworkOnly(),
    },
    // Lineup data: network first, fall back to the last copy when offline.
    {
      matcher: ({ url, sameOrigin, request }) => sameOrigin && request.method === "GET" && url.pathname.startsWith("/api/"),
      handler: new NetworkFirst({
        cacheName: "pw-api",
        networkTimeoutSeconds: 6,
        plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
    // Client-side navigations (React Server Component payloads).
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.headers.get("RSC") === "1",
      handler: new NetworkFirst({
        cacheName: "pw-rsc",
        networkTimeoutSeconds: 6,
        plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
    // Full page loads.
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: new NetworkFirst({
        cacheName: "pw-pages",
        networkTimeoutSeconds: 6,
        plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
    {
      matcher: /\/_next\/static\/.+/i,
      handler: new CacheFirst({
        cacheName: "pw-static",
        plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 365 * 24 * 60 * 60 })],
      }),
    },
    {
      matcher: /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$/i,
      handler: new StaleWhileRevalidate({
        cacheName: "pw-assets",
        plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
  ],
  fallbacks: {
    entries: [{ url: OFFLINE_URL, matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();

/*
 * After each Sync the app sends the list of pages to keep (main tabs and
 * upcoming services) so they open with no internet, even if never visited.
 */
self.addEventListener("message", (event) => {
  const data = event.data as { type?: string; urls?: unknown } | null;
  if (data?.type !== "PW_WARM" || !Array.isArray(data.urls)) return;
  const urls = data.urls.filter((u): u is string => typeof u === "string" && u.startsWith("/") && !u.startsWith("//")).slice(0, 60);
  event.waitUntil(
    (async () => {
      const cache = await caches.open("pw-pages");
      for (const url of urls) {
        try {
          const res = await fetch(url, { credentials: "same-origin", redirect: "follow" });
          // Only keep real pages for a signed-in user, never a redirect to /login.
          if (res.ok && !res.redirected && (res.headers.get("content-type") ?? "").includes("text/html")) await cache.put(url, res);
        } catch {
          // Offline mid-way — keep what we have.
        }
      }
    })(),
  );
});
