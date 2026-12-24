// =============================================================
// tests/e2e/12-light-dark.spec.ts
// =============================================================
// Light and dark page: the device decides until the visitor does,
// and the choice is still there on the next visit.
// =============================================================

import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const WHITE = "rgb(255, 255, 255)";

test("follows the device when nothing was chosen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/contact");
  expect(await background(page)).not.toBe(WHITE);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await background(page)).toBe(WHITE);
});

test("the visitor's choice wins and stays", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contact");
  const dark = page.locator("footer").getByRole("button", { name: "Σκούρο" });
  await expect(async () => {
    await dark.click();
    await expect(dark).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  expect(await background(page)).not.toBe(WHITE);
  await page.reload();
  expect(await background(page)).not.toBe(WHITE);
});

test("paper is always light", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", media: "print" });
  await page.goto("/contact");
  expect(await background(page)).toBe(WHITE);
});
