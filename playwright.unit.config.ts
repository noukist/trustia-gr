// =============================================================
// playwright.unit.config.ts: single rules, without a site or a database
// =============================================================
// Prices, dates and rights, each function on its own: npm run check:units
// (a few seconds). npm run check:all runs them too, before everything else.
//
// The clock of the computer is set to New York on purpose: a date that
// forgets to ask for the time in Greece comes out wrong here.
// =============================================================
import { defineConfig } from "@playwright/test";

process.env.TZ = "America/New_York";

export default defineConfig({
  testDir: "./tests/unit",
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  outputDir: "check-results/unit",
});
