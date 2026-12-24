// The way back in the browser, and a sign-in that ends while a page is open
import { test, expect, root, must, day, pro, cleanSlate, signIn, PASSWORD, SEND_HOUR, SENT } from "./lib";
import type { Page } from "@playwright/test";

test.beforeEach(cleanSlate);

/** Up to the last button of a booking with an hour */
async function readyToSend(page: Page) {
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).first().click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await page.locator("input[type=date]").fill(day(4));
  await page.getByRole("button", { name: "11:00", exact: true }).click();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
}
const bookings = async () => (await must(root.from("bookings").select("id"))).length;

test("Σ10 back and forward after sending: one request, not two", async ({ as }) => {
  const page = await as("customer");
  await readyToSend(page);
  await page.getByRole("button", { name: SEND_HOUR }).click();
  await expect(page.getByText(SENT)).toBeVisible();
  await page.goto("/my-bookings");
  await page.goBack();
  await expect(page.locator("h1").first()).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/my-bookings/);
  await page.reload();
  expect(await bookings()).toBe(1);
});

test("Σ11 the sign-in ends before the last button: no false «sent», and the page says what to do", async ({ as }) => {
  const page = await as("customer");
  await readyToSend(page);
  await page.context().clearCookies();
  await page.getByRole("button", { name: SEND_HOUR }).click();
  await expect(page.getByRole("alert").filter({ hasText: /σύνδε|συνδέ/i }).or(page.locator("input[type=password]")).first()).toBeVisible();
  await expect(page.getByText(SENT)).toHaveCount(0);
  expect(await bookings()).toBe(0);
});

test("Σ12 the sign-in ends while the profile of a professional is open: saving does not pretend", async ({ as }) => {
  const page = await as("pro2");
  await page.goto("/dashboard?tab=profile");
  const bio = page.locator("textarea").first();
  const before = await bio.inputValue();
  await bio.fill("Αυτό δεν πρέπει να χαθεί στα κρυφά.");
  await page.context().clearCookies();
  await page.getByRole("button", { name: /Αποθήκευση/ }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: /\p{L}/u }).or(page.locator("input[type=password]")).first()).toBeVisible();
  expect((await must(root.from("professionals").select("bio").eq("id", (await pro("pro2")).id).single())).bio ?? "").toBe(before);
});

test("Σ13 after signing out on a shared computer, «back» shows nobody's bookings", async ({ page }) => {
  const email = `koinos.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: "Κοινή Οθόνη" } });
  expect(made.error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/profile");
  await expect(page.getByText(email).first()).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "ΚΟ", exact: true }).click(); // the initials open the menu
  await page.getByRole("button", { name: "Αποσύνδεση" }).or(page.getByRole("menuitem", { name: "Αποσύνδεση" })).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/localhost:\d+\/(el)?$/);
  await page.goBack();
  await expect(page.locator("input[type=password]")).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
});
