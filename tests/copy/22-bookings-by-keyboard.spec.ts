// The lists of bookings and the working hours without a mouse:
//   Κ25  the customer asks for another time, changes their mind, cancels
//   Κ26  the professional answers from the list; every card says whose it is
//   Κ27  the working hours: every field has a name, saving is said aloud
//   Κ28  the yearly reminder keeps the keyboard's place
import type { Locator, Page } from "@playwright/test";
import { bookingStatus, cleanSlate, day, expect, makeBooking, must, PEOPLE, pro, root, test } from "./lib";

test.beforeEach(cleanSlate);

/** Enter on a button, once the page is awake and answers */
async function enter(page: Page, button: Locator, then: Locator) {
  await expect(async () => {
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(then).toBeVisible({ timeout: 1500 });
  }).toPass();
}
const holdsFocus = (box: Locator) => expect.poll(() => box.evaluate((el) => el.contains(document.activeElement))).toBe(true);

test("Κ25 another time and a cancellation", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const page = await as("customer");
  await page.goto("/my-bookings");
  const card = page.getByRole("group", { name: PEOPLE.pro2.name });
  const move = card.getByRole("button", { name: "Άλλη ώρα" });
  await enter(page, move, card.getByLabel("Μέρα"));
  await holdsFocus(card.locator("form"));
  await card.getByRole("button", { name: "Πίσω" }).focus();
  await page.keyboard.press("Enter");
  await expect(move).toBeVisible();
  await holdsFocus(card);

  // The reasons act at once, so none of them has the focus when they open
  const reasons = card.getByRole("group", { name: "Γιατί ακυρώνεις;" });
  await enter(page, card.getByRole("button", { name: "Ακύρωση αιτήματος" }), reasons);
  await expect(reasons).toBeFocused();
  expect(await bookingStatus(b.id)).toBe("pending");
  await page.keyboard.press("Tab");
  await holdsFocus(reasons);
  await reasons.getByRole("button", { name: "Άλλος λόγος" }).focus();
  await page.keyboard.press("Enter");
  await expect(card.getByText("Ακυρώθηκε.")).toBeVisible();
  await holdsFocus(card);
  expect(await bookingStatus(b.id)).toBe("cancelled");
});

test("Κ26 the professional answers from the list", async ({ as }) => {
  const first = await makeBooking("customer", "pro2");
  const second = await makeBooking("customer2", "pro2", { booking_date: day(5) });
  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  const card = page.getByRole("group", { name: PEOPLE.customer2.name });
  await expect(page.getByRole("group", { name: PEOPLE.customer.name })).toBeVisible();
  await enter(page, card.getByRole("button", { name: "Δέχομαι" }), card.getByRole("status"));
  await holdsFocus(card);
  expect(await bookingStatus(second.id)).toBe("confirmed");
  expect(await bookingStatus(first.id)).toBe("pending");
});

test("Κ27 the working hours", async ({ as }) => {
  const { id: professional_id } = await pro("pro");
  const before = await must(root.from("availability_slots").select("*").eq("professional_id", professional_id));
  try {
    const page = await as("pro");
    await page.goto("/dashboard?tab=availability");
    const main = page.locator("main").last(); // PR 53 leaves only one
    const saturday = main.getByRole("switch", { name: "Σάββατο" });
    await expect(saturday).toBeVisible();
    const hours = main.getByRole("group", { name: "Ώρες: Σάββατο" });
    if (!(await saturday.isChecked())) {
      await expect(async () => {
        await saturday.focus();
        await page.keyboard.press("Space");
        await expect(saturday).toBeChecked({ timeout: 1000 });
      }).toPass();
    }
    await hours.getByRole("button", { name: "Προσθήκη παραθύρου: Σάββατο" }).focus();
    const slots = await hours.getByLabel("Σάββατο, από").count();
    await page.keyboard.press("Enter");
    await expect(hours.getByLabel("Σάββατο, από")).toHaveCount(slots + 1);
    await hours.getByRole("button", { name: /^Αφαίρεση: Σάββατο/ }).last().focus();
    await page.keyboard.press("Enter");
    await expect(hours.getByLabel("Σάββατο, από")).toHaveCount(slots);
    await holdsFocus(hours); // not on Monday, where Enter would close the day

    await main.getByLabel("Μέρα που δεν δουλεύεις").fill(day(20));
    await main.getByRole("button", { name: "Προσθήκη", exact: true }).focus();
    await page.keyboard.press("Enter");
    const dayOff = main.getByRole("button", { name: new RegExp(`^Αφαίρεση: \\d.*${day(20).slice(0, 4)}`) });
    await expect(dayOff).toHaveCount(1);
    await dayOff.focus();
    await page.keyboard.press("Enter");
    await expect(dayOff).toHaveCount(0);
    await holdsFocus(main);

    const nameless = await main.locator("input:not([type=hidden])").evaluateAll((fields) =>
      (fields as HTMLInputElement[]).filter((f) => !f.labels?.length && !f.getAttribute("aria-label")).map((f) => f.outerHTML.slice(0, 80)));
    expect(nameless).toEqual([]);

    const save = main.getByRole("button", { name: "Αποθήκευση Προγράμματος" });
    await save.focus();
    await page.keyboard.press("Enter");
    await expect(main.getByRole("status").filter({ hasText: "Αποθηκεύτηκε" })).toBeVisible();
    await expect(save).toBeFocused();
  } finally {
    await must(root.from("availability_slots").delete().eq("professional_id", professional_id).select("id"));
    if (before.length) await must(root.from("availability_slots").insert(before).select("id"));
  }
});

test("Κ28 the yearly reminder", async ({ as }) => {
  await must(root.from("service_reminders").delete().neq("category_id", "").select("category_id"));
  const page = await as("customer");
  await page.goto("/my-bookings");
  const box = page.locator("#service-reminders");
  const first = box.getByRole("switch").first();
  await expect(async () => {
    await first.focus();
    if (!(await first.isChecked())) await page.keyboard.press("Space");
    await expect(box.getByText("Θα σου το θυμίσουμε")).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(first).toBeFocused();
  await must(root.from("service_reminders").delete().neq("category_id", "").select("category_id"));
});
