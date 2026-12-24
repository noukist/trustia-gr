// Makes the small version (240 px) of every picture in public/img/objects/.
// Run it after adding or changing one:   node tools/small-pictures.mjs
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp"; // comes with Next.js

const from = join(import.meta.dirname, "..", "public", "img", "objects");
mkdirSync(join(from, "small"), { recursive: true });
const pictures = readdirSync(from).filter((f) => f.endsWith(".webp"));
for (const file of pictures)
  await sharp(join(from, file)).resize(240, 240).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(join(from, "small", file));
console.log(`${pictures.length} pictures`);
