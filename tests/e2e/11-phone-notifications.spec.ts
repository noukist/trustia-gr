// =============================================================
// 11-phone-notifications.spec.ts
// =============================================================
// The files a phone needs for notifications must be reachable for
// everybody, without a language prefix or a redirect. If proxy.ts ever
// catches them, every phone goes silent and nothing else looks broken.
//
// Who may switch a phone on, and what is sent, is checked in the
// database: tests/db/phone_notifications.sql. Nothing here writes to it.
// =============================================================

import { test, expect } from "./fixtures";

test("the worker that shows notifications is served as it is", async ({ request }) => {
  const answer = await request.get("/sw.js", { maxRedirects: 0 });
  expect(answer.status()).toBe(200);
  expect(answer.headers()["content-type"]).toContain("javascript");
  expect(await answer.text()).toContain("showNotification");
});

test("Trustia can be put on the Home Screen, and its icons exist", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const manifest = await (await request.get("/manifest.webmanifest", { maxRedirects: 0 })).json();
  expect(manifest.display).toBe("standalone"); // an iPhone allows notifications only with this
  for (const icon of manifest.icons) {
    const picture = await request.get(icon.src);
    expect(picture.status()).toBe(200);
    expect(picture.headers()["content-type"]).toBe("image/png");
  }
});

test("a visitor is never asked about notifications", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("header").first()).toBeVisible();
  await expect(page.getByLabel("Ειδοποιήσεις στο κινητό")).toHaveCount(0);
});
