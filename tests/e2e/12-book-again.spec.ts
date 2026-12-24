// =============================================================
// 12-book-again.spec.ts
// =============================================================
// The link of a yearly service reminder, opened weeks later by somebody
// who is no longer signed in: login first, and then back to the same
// form. Nothing about the older booking may show before that.
//
// Another time, book again and the reminders themselves are checked in
// the database: tests/db/other_time_and_reminders.sql.
// =============================================================

import { test, expect } from "./fixtures";

const SOME_ID = "11111111-1111-4111-8111-111111111111";

test("signed out: \"book again\" leads to login and remembers the way back", async ({ page }) => {
  await page.goto("/services?category=plumber");
  const profile = await page.locator('a[href*="/professional/"]').first().getAttribute("href");
  await page.goto(`${profile}?again=${SOME_ID}`);
  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/login$/);
  expect(url.searchParams.get("next")).toBe(`${profile}?again=${SOME_ID}`);
});

test("a broken \"book again\" address simply opens the profile", async ({ page }) => {
  await page.goto("/services?category=plumber");
  const profile = await page.locator('a[href*="/professional/"]').first().getAttribute("href");
  await page.goto(`${profile}?again=not-a-booking`);
  expect(new URL(page.url()).pathname).toBe(profile);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
