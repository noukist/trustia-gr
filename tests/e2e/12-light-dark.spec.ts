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

// One button since the three-way switch left the menu and the footer:
// it turns to the other of the two, and back to "like the device".
const turn = (page: Page) => page.getByRole("button", { name: "Αλλαγή σε φωτεινό ή σκούρο" });
const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test("the visitor's choice wins and stays", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contact");
  await expect(async () => {
    if ((await mode(page)) !== "dark") await turn(page).click();
    expect(await mode(page)).toBe("dark");
  }).toPass();
  expect(await background(page)).not.toBe(WHITE);
  await page.reload();
  expect(await background(page)).not.toBe(WHITE);
});

test("turning back follows the device again", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contact");
  await expect(async () => {
    if ((await mode(page)) !== "dark") await turn(page).click();
    expect(await mode(page)).toBe("dark");
  }).toPass();
  await turn(page).click();
  expect(await mode(page)).toBe("auto"); // not "light": the device is light, so it leads again
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await background(page)).not.toBe(WHITE);
});

test("the footer and the menu offer no three-way choice", async ({ page }) => {
  await page.goto("/contact");
  await expect(page.getByRole("button", { name: "Όπως η συσκευή" })).toHaveCount(0);
});

test("paper is always light", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", media: "print" });
  await page.goto("/contact");
  expect(await background(page)).toBe(WHITE);
});
