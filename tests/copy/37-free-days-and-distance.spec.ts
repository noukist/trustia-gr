// Found by Stathi on 24 December, on live: they asked for Friday 1 January from somebody who works on Monday
// and Tuesday, and read "find another day" again and again. Then a request from Θέρμη left for Athens without a word.
import { test, expect, root, must, pro, day, cleanSlate, makeBooking } from "./lib";
import { formatter } from "@/lib/format";
import type { Page } from "@playwright/test";

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const words = (date: string, en = false) => formatter(en).weekday(date);
const chips = (page: Page, name = "Οι πρώτες ελεύθερες μέρες") => page.getByRole("group", { name }).getByRole("button");
let hours: Record<string, unknown>[], areas: Record<string, unknown>[];
let base: { id: string; city: string | null; lat: number | null; lng: number | null };

test.beforeAll(async () => {
  const { id } = await pro("pro");
  hours = await must(root.from("availability_slots").select("*").eq("professional_id", id));
  areas = await must(root.from("professional_areas").select("*").eq("professional_id", id));
  base = await must(root.from("professionals").select("id, city, lat, lng").eq("id", id).single());
});
async function setHours(rows: Record<string, unknown>[]) {
  await must(root.from("availability_slots").delete().eq("professional_id", base.id).select("id"));
  if (rows.length) await must(root.from("availability_slots").insert(rows).select("id"));
}
async function setAreas(rows: Record<string, unknown>[]) {
  await must(root.from("professional_areas").delete().eq("professional_id", base.id).select("area_id"));
  if (rows.length) await must(root.from("professional_areas").insert(rows).select("area_id"));
}
test.beforeEach(cleanSlate);
test.afterEach(async () => {
  await setHours(hours);
  await setAreas(areas);
  const { id, ...rest } = base;
  await must(root.from("professionals").update({ ...rest, vacation_start: null, vacation_end: null }).eq("id", id).select("id"));
});

async function toTheDay(page: Page, en = false) {
  await page.goto(`${en ? "/en" : ""}/professional/${(await pro("pro")).slug}`);
  await page.getByRole("button", { name: en ? /book/i : /^Ραντεβού( online)?$/ }).first().click();
  await page.getByRole("dialog").getByRole("checkbox").first().check();
  await page.getByRole("dialog").getByRole("button", { name: en ? /Next/ : /Επόμενο/ }).click();
}
/** Works on one weekday only, 09:00 to 10:00: one job of an hour fills it */
const oneDay = (date: string) => ({ professional_id: base.id, day_of_week: weekdayOf(date), start_time: "09:00", end_time: "10:00", is_blocked: false });

for (const width of [360, 1280])
  test(`Λ20 the first free days, without the full, the closed and the holidays, at ${width}`, async ({ as }) => {
    const [full, closed, away, free] = [day(3), day(10), day(17), day(24)];
    await setHours([oneDay(full), { ...oneDay(full), day_of_week: null, start_time: "00:00", end_time: "23:59", is_blocked: true, blocked_date: closed }]);
    await must(root.from("professionals").update({ vacation_start: day(16), vacation_end: day(18) }).eq("id", base.id).select("id"));
    await makeBooking("customer2", "pro", { booking_date: full, booking_mode: "full", status: "confirmed", start_time: "09:00", end_time: "10:00" });
    const page = await as("customer");
    await page.setViewportSize({ width, height: 760 });
    await toTheDay(page);
    await expect(chips(page).first()).toHaveText(words(free));
    for (const date of [full, closed, away]) await expect(chips(page).getByText(words(date))).toHaveCount(0);
    expect(await page.getByRole("dialog", { name: "Ημερομηνία & Ώρα" }).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    await chips(page).first().click();
    await expect(chips(page).first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#booking-date")).toHaveValue(free);
    await page.getByRole("button", { name: "09:00", exact: true }).click();
    await page.getByRole("button", { name: /Επόμενο/ }).click();
    await expect(page.getByText(words(free)).first()).toBeVisible();
  });

test("Λ21 in English; a closed day by hand still says so, and the free days stay in sight", async ({ as }) => {
  await setHours([oneDay(day(3))]);
  const page = await as("customer");
  await toTheDay(page, true);
  await expect(chips(page, "The first free days").first()).toHaveText(words(day(3), true));
  await page.locator("#booking-date").fill(day(4));
  await expect(page.getByText("No free time on this day.")).toBeVisible();
  await expect(chips(page, "The first free days").first()).toBeVisible();
});

test("Λ22 no hours at all: it says to call. Lost internet: it says so and tries again", async ({ as }) => {
  await setHours([]);
  const page = await as("customer");
  await toTheDay(page);
  await expect(page.getByText("Δεν έχει βάλει ώρες ακόμα. Πάρε τηλέφωνο.")).toBeVisible();

  await setHours([oneDay(day(3))]);
  await page.route("**/rest/v1/rpc/busy_times*", (r) => r.abort());
  await page.locator("#booking-date").fill(day(3));
  await expect(page.getByText("Δεν φορτώθηκαν οι ώρες.")).toBeVisible();
  await page.unroute("**/rest/v1/rpc/busy_times*");
  await page.getByRole("button", { name: "Δοκίμασε ξανά" }).click();
  await expect(page.getByRole("button", { name: "09:00", exact: true })).toBeVisible();
});

test("Λ23 a job far away: the customer reads it before sending, and may still send", async ({ as }) => {
  await setAreas([]);
  await must(root.from("professionals").update({ city: "Αθήνα", lat: 37.9755, lng: 23.7348 }).eq("id", base.id).select("id"));
  await setHours([oneDay(day(3))]);
  const page = await as("customer");
  await toTheDay(page);
  await chips(page).first().click();
  await page.getByRole("button", { name: "09:00", exact: true }).click();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  const where = page.getByPlaceholder("Χωριό ή περιοχή");
  const far = page.getByText(/Είναι μακριά, περίπου \d+ χλμ/);
  await where.fill("Θέρμη");
  await page.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
  await expect(far).toContainText("Αθήνα");
  await where.fill("Περιστέρι");
  await page.getByRole("option", { name: /^Περιστέρι/ }).first().click();
  await expect(far).toHaveCount(0);

  // With chosen areas those decide, not the base
  await setAreas([{ professional_id: base.id, area_id: "thermi" }]);
  await where.fill("Θέρμη");
  await page.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
  await page.waitForLoadState("networkidle");
  await expect(far).toHaveCount(0);
  await where.fill("Περιστέρι");
  await page.getByRole("option", { name: /^Περιστέρι/ }).first().click();
  await expect(far).toContainText("Θέρμη");
  await page.getByRole("button", { name: /Αποστολή αιτήματος/ }).click();
  await expect(page.getByText("Το αίτημα στάλθηκε!")).toBeVisible();
});
