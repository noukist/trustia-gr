// =============================================================
// scripts/check-brands.mjs: can the site still change its name?
// =============================================================
//   npm run check:brands
//
// Makes a copy for every folder in brands/, in a temporary place, and stops
// with an error if our name is left anywhere or the copy does not compile.
// Then the same without each part of scripts/parts.mjs. Runs on every pull
// request, so a new page cannot quietly bring our name back or tie a part down.
// =============================================================
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./new-brand.mjs";
import { PARTS } from "./parts.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const brands = readdirSync(join(root, "brands"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const parts = Object.keys(PARTS);
// Every brand as its brand.json says. Then the first one without each part, and without all of them
const tries = [
  ...brands.map((brand) => ({ brand, title: brand })),
  ...parts.map((id) => ({ brand: brands[0], title: `${brands[0]} without ${id}`, without: [id] })),
  { brand: brands[0], title: `${brands[0]} without any of the ${parts.length} parts`, without: parts },
];
let failed = false;

for (const { brand, title, without } of tries) {
  const place = mkdtempSync(join(tmpdir(), "brand-"));
  const out = join(place, brand);
  try {
    const r = build(join(root, "brands", brand), out, without);
    if (r.left.length) throw new Error(`left in the copy:\n  ${r.left.join("\n  ")}`);
    symlinkSync(join(root, "node_modules"), join(out, "node_modules"), "junction");
    execFileSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", out], { stdio: "pipe", encoding: "utf8" });
    console.log(`✓ ${title}: ${r.files} files, clean, compiles`);
  } catch (e) {
    failed = true;
    console.error(`✗ ${title}: ${e.stdout || e.message}`);
  } finally {
    rmSync(place, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
