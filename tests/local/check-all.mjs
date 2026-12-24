// =============================================================
// tests/local/check-all.mjs: the full check with one command
// =============================================================
//   npm run check:all              everything, from zero (about 5 minutes)
//   npm run check:all -- 05 06     only the files that start with 05 and 06
//
// On GitHub the same runs without any computer of yours:
//   Actions → "Full check" → Run workflow (.github/workflows/full-check.yml)
//
// 1. builds the throwaway copy (copy.mjs)   2. builds the site for it
// 3. runs tests/copy/   4. stops the site and removes the copy
// The live site, its database and its people are never touched.
// =============================================================
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = "3100";
const run = (title, args, env = process.env) => {
  console.log(`\n── ${title}`);
  return spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", env }).status === 0;
};
const copy = (command) => run(command === "start" ? "The copy" : "Cleaning up", ["tests/local/copy.mjs", command]);

let site, ok = false;
try {
  // The quickest first: no copy, no browser, a few seconds
  if (!run("Prices, dates and rights", ["node_modules/@playwright/test/cli.js", "test", "-c", "playwright.unit.config.ts"])) throw new Error("The checks of prices, dates and rights failed.");
  if (!run("The AI features", ["node_modules/@playwright/test/cli.js", "test", "-c", "playwright.ai.config.ts"])) throw new Error("The checks of the AI features failed.");
  if (!copy("start")) throw new Error("The copy did not start.");

  const env = { ...process.env, CI: process.env.CI ?? "" };
  for (const line of readFileSync(join(root, ".env.copy"), "utf8").split("\n"))
    if (/^\w+=/.test(line)) env[line.slice(0, line.indexOf("="))] = line.slice(line.indexOf("=") + 1);
  // An .env.local may hold real keys. Empty values here win over it, so nothing of the copy can reach a paid or real service.
  for (const key of ["RESEND_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_MAPS_API_KEY",
    "GOOGLE_TRANSLATE_API_KEY", "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "NEXT_PUBLIC_GOOGLE_PLACES_KEY", "NEXT_PUBLIC_GA_ID", "ANTHROPIC_API_KEY"]) env[key] = "";

  const next = "node_modules/next/dist/bin/next";
  rmSync(join(root, ".next", "cache", "fetch-cache"), { recursive: true, force: true }); // people of an earlier copy
  if (!run("The site", [next, "build"], env)) throw new Error("The site did not build.");
  site = spawn(process.execPath, [next, "start", "-p", PORT], { cwd: root, env, stdio: "ignore" });
  for (let i = 0; ; i++) {
    if (site.exitCode !== null) throw new Error(`The site did not start. Is something else using port ${PORT}?`);
    if ((await fetch(`http://localhost:${PORT}/login`).catch(() => null))?.ok) break;
    if (i > 60) throw new Error("The site does not answer.");
    await new Promise((r) => setTimeout(r, 1000));
  }

  rmSync(join(root, "check-report"), { recursive: true, force: true });
  ok = run("The tests", ["node_modules/@playwright/test/cli.js", "test", "-c", "playwright.copy.config.ts", ...process.argv.slice(2)], env);
  summary();
} catch (e) {
  console.error("\n✗ " + e.message);
} finally {
  site?.kill();
  if (!process.env.KEEP_COPY) copy("stop");
}
console.log(ok ? "\n✓ Everything passed." : "\n✗ Something failed. Pictures and details: npx playwright show-report check-report");
process.exit(ok ? 0 : 1);

/** On GitHub: the result in words, on the page of the run */
function summary() {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  const report = JSON.parse(readFileSync(join(root, "check-results.json"), "utf8"));
  const tests = [];
  const walk = (suite) => { suite.specs?.forEach((s) => tests.push(s)); suite.suites?.forEach(walk); };
  report.suites.forEach(walk);
  const failed = tests.filter((t) => !t.ok);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
    failed.length ? `## ❌ ${failed.length} από τις ${tests.length} ιστορίες δεν πέρασαν` : `## ✅ Πέρασαν και οι ${tests.length} ιστορίες`,
    "", ...failed.map((t) => `- ${t.title}`), "",
    "Οι κωδικοί (Π1, Ζ3, Χ5…) είναι οι ίδιοι με του εγγράφου με τις ιστορίες. Εικόνες από ό,τι χάλασε: στο «Artifacts», κάτω.", "",
  ].join("\n"));
}
