// =============================================================
// 10-listed-pages.spec.ts
// =============================================================
// Which "category in a place" pages search engines may list
// (lib/areaPages.ts), and that claims we cannot prove stay out of the
// public pages. Reads only.
// =============================================================

import { test, expect } from "./fixtures";

test("neighbourhood pages open but are not listed", async ({ page, request }) => {
  await page.goto("/plumber/kentro");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator("h1")).toContainText("Υδραυλικός");

  // Every neighbourhood of every category used to be here: over 4,000 addresses
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("/plumber/kentro<");
  // A category page is listed once it has enough real professionals; the general pages always are
  expect(sitemap).toContain("/professionals<");
});

test("a city has its own page, in both languages", async ({ page }) => {
  await page.goto("/plumber/kavala");
  await expect(page.locator("h1")).toContainText("Καβάλα");
  await page.goto("/en/plumber/kavala");
  await expect(page.locator("h1")).toContainText("Kavala");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/en\/plumber\/kavala$/);
});

test("no percentage is claimed for other platforms", async ({ page }) => {
  for (const path of ["/", "/professionals"]) {
    await page.goto(path);
    await expect(page.locator("main, body").first()).not.toContainText(/15\s*[-–]\s*20/);
  }
});
