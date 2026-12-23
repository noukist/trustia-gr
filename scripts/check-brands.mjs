// =============================================================
// scripts/check-brands.mjs: can the site still change its name?
// =============================================================
//   npm run check:brands
//
// Makes a copy for every folder in brands/, in a temporary place, and stops
// with an error if our name is left anywhere or the copy does not compile.
// Runs on every pull request, so a new page cannot quietly bring our name back.
// =============================================================
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./new-brand.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = false;

for (const entry of readdirSync(join(root, "brands"), { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const place = mkdtempSync(join(tmpdir(), "brand-"));
  const out = join(place, entry.name);
  try {
    const r = build(join(root, "brands", entry.name), out);
    if (r.left.length) throw new Error(`our name is left in:\n  ${r.left.join("\n  ")}`);
    symlinkSync(join(root, "node_modules"), join(out, "node_modules"), "junction");
    execFileSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", out], { stdio: "pipe", encoding: "utf8" });
    console.log(`✓ ${entry.name}: ${r.files} files, no trace of our name, compiles`);
  } catch (e) {
    failed = true;
    console.error(`✗ ${entry.name}: ${e.stdout || e.message}`);
  } finally {
    rmSync(place, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
