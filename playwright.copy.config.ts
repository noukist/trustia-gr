// =============================================================
// playwright.copy.config.ts: the full check, on the throwaway copy
// =============================================================
// Start everything with one command:   npm run check:all
// (tests/local/check-all.mjs builds the copy, the site and runs this)
//
// Different from playwright.config.ts, which only reads the live project:
// here people sign in, book, review and try to break things, so the
// tests refuse to start on any address that is not on this computer
// (tests/copy/lib.ts).
// =============================================================
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/copy",
  fullyParallel: false,
  workers: 1,          // one shared database: tests run one after the other
  retries: 0,          // a test that passes only the second time is a finding
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "check-report" }], ["json", { outputFile: "check-results.json" }]],
  outputDir: "check-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.COPY_SITE_URL ?? "http://localhost:3100",
    locale: "el-GR",
    timezoneId: "Europe/Athens",
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    trace: "off",
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
});
