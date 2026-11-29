// Renders the PWA icons from the SVG sources. Run: npm run icons
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const icon = await readFile("public/icons/icon.svg");
const maskable = await readFile("public/icons/maskable.svg");
const jobs = [
  [icon, 192, "public/icons/icon-192.png"],
  [icon, 512, "public/icons/icon-512.png"],
  [maskable, 192, "public/icons/maskable-192.png"],
  [maskable, 512, "public/icons/maskable-512.png"],
  [maskable, 180, "public/apple-touch-icon.png"],
  [icon, 48, "src/app/favicon.png"],
];
for (const [src, size, out] of jobs) {
  await sharp(src, { density: 384 }).resize(size, size).png().toFile(out);
  console.log("wrote", out);
}
