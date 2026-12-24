// =============================================================
// playwright.ai.config.ts: the checks of the AI features
// =============================================================
//   npm run check:ai      a few seconds, no browser, no network, no cost
//
// Playwright is here only as the test runner the project already has.
// =============================================================
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/ai",
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  outputDir: "check-results/ai",
});
