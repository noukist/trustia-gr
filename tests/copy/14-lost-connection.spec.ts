// =============================================================
// tests/copy/14-lost-connection.spec.ts
// =============================================================
// Το ίντερνετ κόβεται. Parts of a page arrive after it is shown (the bell,
// the sign-out). A lost one must not take the page with it.
// =============================================================

import { test, expect, pro } from "./lib";

const SCRIPT = /\/_next\/static\/.*\.js/;

test("Δ1 connection lost after the page is shown: a signed-in person keeps the page", async ({ as }) => {
  const page = await as("customer");
  let loaded = false, dropped = 0;
  await page.route(SCRIPT, (route) => { if (loaded) { dropped++; return route.abort(); } return route.continue(); });
  page.once("load", () => { loaded = true; });
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await page.waitForTimeout(2000);
  expect(dropped, "nothing was cut off, so this test shows nothing").toBeGreaterThan(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("header")).toBeVisible();
  await expect(page.getByText("This page couldn")).toHaveCount(0);
});

test("Δ2 sign-out without a connection says that it did not work", async ({ as }) => {
  const page = await as("customer");
  await page.goto("/");
  const menu = page.locator("header button[aria-haspopup=true]").last();
  await menu.click();
  const out = page.getByRole("button", { name: "Αποσύνδεση" }).or(page.getByRole("menuitem", { name: "Αποσύνδεση" })).first();
  await expect(out).toBeVisible();
  await page.context().setOffline(true);
  await out.click();
  await expect(page.getByText("Δεν έγινε αποσύνδεση")).toBeVisible();
  await page.context().setOffline(false);
});
