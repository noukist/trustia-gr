// The newer pieces without a mouse, and on narrow and wide phones:
//   Κ20  a booking with a photo, from the button to the answer
//   Κ21  the review and report windows take the focus and give it back
//   Κ22  the calendar: Escape closes the large photo, not the booking
//   Κ23  a button that disappears does not take the keyboard's place with it
//   Κ24  nothing is wider than the phone, from 320 to 430
import type { Page } from "@playwright/test";
import { cleanSlate, customerId, day, expect, makeBooking, must, pro, root, SENT, test } from "./lib";

test.beforeEach(cleanSlate);

/** A press with the keyboard only. The page may still be waking up: again until it answers */
async function enter(page: Page, button: ReturnType<Page["getByRole"]>, then: ReturnType<Page["getByRole"]>) {
  await expect(async () => {
    if (await then.isVisible()) return; // it was only slow: a second press would take the focus away again
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(then).toBeVisible({ timeout: 1500 });
  }).toPass();
}
const windowOver = (page: Page) => page.locator("[role=dialog][aria-modal=true]:not([aria-label=\"Μενού πλοήγησης\"])");
const holdsFocus = (box: ReturnType<Page["locator"]>) => box.evaluate((el) => el.contains(document.activeElement));
/** Tab until this has the focus, and never outside the box on the way */
async function tabTo(page: Page, box: ReturnType<Page["locator"]>, target: ReturnType<Page["locator"]>) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    expect(await holdsFocus(box)).toBe(true);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reaches it");
}
const PICTURE = async (page: Page) => ({
  name: "a.png", mimeType: "image/png",
  buffer: Buffer.from(await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 700;
    c.getContext("2d")!.fillRect(0, 0, 900, 700);
    return c.toDataURL("image/png").split(",")[1];
  }), "base64"),
});

test("Κ20 a booking with a photo, without a mouse", async ({ as }) => {
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  const opener = page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first();
  const box = windowOver(page);
  await enter(page, opener, box);
  expect(await holdsFocus(box)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(opener).toBeFocused();

  await enter(page, opener, box);
  await page.locator("#booking-date").fill(day(4));
  await page.getByTestId("photo-input").setInputFiles(await PICTURE(page));
  const remove = box.getByRole("button", { name: "Αφαίρεσε: Φωτογραφία 1" });
  await tabTo(page, box, remove);
  await page.keyboard.press("Enter");
  await expect(remove).toHaveCount(0);
  await expect.poll(() => holdsFocus(box)).toBe(true);
  await tabTo(page, box, box.locator("button[type=submit]"));
  await page.keyboard.press("Enter");
  await expect(page.getByText(SENT)).toBeVisible();
  await expect.poll(() => holdsFocus(box)).toBe(true);
});

test("Κ21 the review and report windows", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  const write = page.getByRole("button", { name: "Γράψε κριτική" });
  const box = windowOver(page);
  await enter(page, write, box);
  expect(await holdsFocus(box)).toBe(true);
  await tabTo(page, box, box.getByRole("group", { name: "Κράτησε την τιμή;" }).getByRole("button", { name: "Ναι" }));
  await page.keyboard.press("Space");
  await expect(box.getByRole("group", { name: "Κράτησε την τιμή;" }).getByRole("button", { name: "Ναι" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(write).toBeFocused();

  const { id: professional_id, slug } = await pro("pro2");
  await must(root.from("reviews").insert({ professional_id, customer_id: await customerId("customer2"), rating: 5, type: "user", weight: 0.5, status: "active" }).select("id"));
  await page.goto(`/professional/${slug}`);
  const report = page.getByRole("button", { name: "Αναφορά", exact: true }).last();
  await enter(page, report, box);
  expect(await holdsFocus(box)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(report).toBeFocused();
});

test("Κ22 the calendar: Escape for the photo, then for the booking", async ({ as }) => {
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  const box = windowOver(page);
  await enter(page, page.getByRole("button", { name: "Ραντεβού online" }).first(), box);
  await box.getByRole("checkbox").first().check();
  await box.getByRole("button", { name: /Επόμενο|Συνέχεια/ }).click();
  await expect.poll(() => holdsFocus(box)).toBe(true); // the pressed button is gone
  for (let ahead = 1; ahead < 9; ahead++) {
    await box.locator("#booking-date").fill(day(ahead));
    await page.waitForTimeout(500);
    if (await box.getByRole("button", { name: /^\d\d:\d\d$/ }).count()) break;
  }
  await box.getByRole("button", { name: /^\d\d:\d\d$/ }).first().click();
  await box.getByRole("button", { name: /Επόμενο|Συνέχεια/ }).click();
  await box.locator("#booking-desc").fill("Στάζει η βρύση");
  await page.getByTestId("photo-input").setInputFiles(await PICTURE(page));
  await box.getByRole("button", { name: "Άνοιξε: Φωτογραφία 1" }).click();
  const large = page.locator("dialog[open]");
  await expect(large).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(large).toHaveCount(0);
  await expect(box.locator("#booking-desc")).toHaveValue("Στάζει η βρύση");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
});

test("Κ23 the keyboard keeps its place", async ({ as }) => {
  await must(root.from("missing_services").delete().neq("key", "").select("key"));
  const visitor = await as("customer");
  await visitor.goto(`/services?missing=${encodeURIComponent("επισκευή ποδηλάτων")}`);
  const field = visitor.locator("#missing");
  await enter(visitor, field.getByRole("button", { name: "Στείλε" }), field.getByRole("status"));
  await expect(field).toBeFocused();

  const { id: professional_id, user_id } = await pro("pro2");
  const review = await must(root.from("reviews").insert({ professional_id, customer_id: await customerId("customer"), rating: 1, type: "user", weight: 0.5, status: "active" }).select("id").single());
  await must(root.from("reports").insert({ reporter_id: user_id, target_type: "review", target_id: review.id, reason: "spam", status: "pending" }).select("id"));
  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await admin.bringToFront(); // a window behind another one is "inactive", whatever has the focus in it
  const form = admin.getByRole("group", { name: "Γιατί κατεβαίνει;" });
  await enter(admin, admin.getByRole("button", { name: "Κατέβασε την κριτική" }), form);
  await expect(form.getByRole("radio", { checked: true })).toBeFocused();
  const yes = form.getByRole("button", { name: "Ναι, κατέβασέ την" });
  await yes.focus();
  await admin.keyboard.press("Enter");
  await expect(admin.getByRole("button", { name: "Βάλε την πίσω" })).toBeFocused();
  await admin.keyboard.press("Enter");
  await expect(admin.getByRole("button", { name: "Κατέβασε την κριτική" })).toBeFocused();
});

test("Κ24 phones from 320 to 430", async ({ as }) => {
  test.slow();
  const b = await makeBooking("customer", "pro2");
  const { id: professional_id, slug } = await pro("pro2");
  await must(root.from("reviews").insert({ professional_id, customer_id: await customerId("customer2"), rating: 5, type: "user", weight: 0.5, status: "active" }).select("id"));
  await must(root.rpc("suggest_service", { p_name: "Συντήρηση ηλεκτρομηχανολογικών εγκαταστάσεων" }));
  const fits = async (page: Page, where: string) => {
    const [seen, wide] = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    expect(wide, where).toBeLessThanOrEqual(seen);
    for (const box of await windowOver(page).all())
      expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), `window: ${where}`).toBeLessThanOrEqual(0);
  };
  const [customer, boss, admin] = [await as("customer"), await as("pro2"), await as("admin")];
  for (const width of [320, 360, 393, 430]) {
    for (const page of [customer, boss, admin]) await page.setViewportSize({ width, height: 740 });
    for (const [page, path] of [[customer, `/bookings/${b.id}`], [customer, "/services?missing=συντήρηση ανελκυστήρων"], [boss, "/dashboard"], [boss, `/bookings/${b.id}`], [admin, "/admin?tab=categories"], [admin, "/admin?tab=reports"]] as const) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await fits(page, `${path} at ${width}`);
    }
    await customer.goto(`/professional/${slug}`);
    await enter(customer, customer.getByRole("button", { name: "Ραντεβού", exact: true }), windowOver(customer));
    await customer.getByTestId("photo-input").setInputFiles([1, 2, 3].map(() => ({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") })));
    await expect(customer.getByRole("button", { name: /^Άνοιξε/ })).toHaveCount(3);
    await fits(customer, `booking window at ${width}`);
    await customer.keyboard.press("Escape");
    await enter(customer, customer.getByRole("button", { name: "Αναφορά", exact: true }).last(), windowOver(customer));
    await fits(customer, `report window at ${width}`);
  }
});
