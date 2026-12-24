// =============================================================
// 10-booking-page.spec.ts
// =============================================================
// The page of a booking and the addresses around it, for somebody who
// is NOT signed in: nothing may leak, and the way back must be kept.
//
// The rules for signed-in people (who may accept, cancel, say that it
// was done, and what the clock does) are checked inside the database:
// tests/db/booking_clock.sql. Nothing here writes to the database.
// =============================================================

import { test, expect } from "./fixtures";

const SOME_ID = "11111111-1111-4111-8111-111111111111";

for (const prefix of ["", "/en"]) {
  test(`signed out: ${prefix || "/el"} booking leads to login and remembers the way back`, async ({ page }) => {
    await page.goto(`${prefix}/bookings/${SOME_ID}`);
    const url = new URL(page.url());
    expect(url.pathname).toBe(`${prefix}/login`);
    expect(url.searchParams.get("next")).toBe(`${prefix}/bookings/${SOME_ID}`);
  });
}

test("an address that is no booking gives the not-found page", async ({ page }) => {
  await page.goto("/bookings/not-a-booking");
  await expect(page.getByRole("heading", { name: "Αυτή η σελίδα δεν υπάρχει" })).toBeVisible();
});

test("calendar file is closed to strangers", async ({ request }) => {
  expect((await request.get(`/api/bookings/${SOME_ID}/calendar`)).status()).toBe(401);
  expect((await request.get("/api/bookings/not-a-booking/calendar")).status()).toBe(404);
});

test("the address the database calls answers without telling anything", async ({ request }) => {
  const answer = await request.post("/api/notifications/send");
  expect(answer.status()).toBe(204);
  expect(await answer.text()).toBe("");
  expect((await request.get("/api/notifications/send")).status()).toBe(405);
});
