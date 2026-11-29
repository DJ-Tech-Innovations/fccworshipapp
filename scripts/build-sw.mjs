// Bundles src/sw/sw.ts (Serwist) into public/sw.js with a precache manifest.
// Runs before `next build` (see the "prebuild" script). Kept outside the
// Next.js bundler so it works with Turbopack and Cache Components.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const revision = createHash("sha256")
  .update((await readFile("src/sw/sw.ts")) + String(Date.now()))
  .digest("hex")
  .slice(0, 12);

const precache = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/apple-touch-icon.png",
  "/brand/logo.svg",
].map((url) => ({ url, revision }));

await build({
  entryPoints: ["src/sw/sw.ts"],
  outfile: "public/sw.js",
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: process.env.NODE_ENV !== "development",
  define: {
    "self.__SW_MANIFEST": JSON.stringify(precache),
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production"),
  },
  logLevel: "info",
});
