// Days and hours of Greece: the server's clock runs on another zone, and a day has an end as well as a start
import { test, expect, root, must, pro } from "./lib";
import { isOnVacation, nowInGreece } from "../../lib/open-today";
import { greekTime } from "../../lib/bookings";

test("Ω1 the date is the one in Greece, also just after midnight and in the week the clocks change", () => {
  // 00:30 on New Year's Day in Greece is still last year in UTC
  expect(nowInGreece(new Date("2026-12-31T22:30:00Z"))).toMatchObject({ date: "2027-01-01", day: 5, time: "00:30:00" });
  expect(nowInGreece(new Date("2027-06-30T21:30:00Z")).date).toBe("2027-07-01"); // three hours ahead in summer
  // The same hour before and after the last Sunday of March and of October
  expect(greekTime("2027-03-27", "10:00").toISOString()).toBe("2027-03-27T08:00:00.000Z");
  expect(greekTime("2027-03-28", "10:00").toISOString()).toBe("2027-03-28T07:00:00.000Z");
  expect(greekTime("2027-10-30", "10:00").toISOString()).toBe("2027-10-30T07:00:00.000Z");
  expect(greekTime("2027-10-31", "10:00").toISOString()).toBe("2027-10-31T08:00:00.000Z");
});

test("Ω2 a holiday counts its first and its last day, on the profile and in the search", async ({ page }) => {
  const days = { vacation_start: "2027-08-10", vacation_end: "2027-08-20" };
  expect(["2027-08-09", "2027-08-10", "2027-08-20", "2027-08-21"].map((d) => isOnVacation(days, d))).toEqual([false, true, true, false]);

  const away = await pro("pro"), today = nowInGreece().date;
  const { category_id, slug } = (await must(root.from("professionals").select("category_id, slug").eq("id", away.id))) [0];
  const card = page.locator(`main a[href*="/professional/${slug}"]`).first();
  const holiday = (from: string | null, to: string | null) =>
    must(root.from("professionals").update({ vacation_start: from, vacation_end: to }).eq("id", away.id).select("id"));
  try {
    await holiday(null, null);
    await page.goto(`/services?category=${category_id}&radius=all`);
    await expect(card).toBeVisible();
    await holiday(today, today); // one day off: today
    await page.reload();
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.goto(`/professional/${slug}`);
    await expect(page.getByText(/διακοπές/i).first()).toBeVisible();
  } finally {
    await holiday(null, null);
  }
});
