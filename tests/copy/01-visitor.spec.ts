// Visitor stories: someone who has not signed in
import { test, expect, pro, root, must, cleanSlate } from "./lib";

const PAGES = ["", "/services", "/professionals", "/professionals/pricing", "/how-it-works", "/contact",
  "/login", "/register", "/register/professional", "/terms", "/privacy", "/cookies", "/plumber/kentro"];

test.beforeAll(cleanSlate);

for (const lang of ["", "/en"]) for (const path of PAGES)
  test(`Ε1 page opens: ${lang}${path || "/"}`, async ({ page }) => {
    const answer = await page.goto(`${lang}${path}` || "/");
    expect(answer!.status()).toBe(200);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    // On a phone nothing may stick out to the side
    await page.setViewportSize({ width: 375, height: 740 });
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, "pixels wider than the phone").toBeLessThanOrEqual(0);
  });

test("Ε2 a page that does not exist says so", async ({ page }) => {
  expect((await page.goto("/den-yparxei-tipota"))!.status()).toBe(404);
  expect((await page.goto("/professional/den-yparxei"))!.status()).toBe(404);
});

test("Ε3 the phone asks for sign-in and is not hidden in the page", async ({ page }) => {
  const p = await pro("pro2");
  await page.goto(`/professional/${p.slug}`);
  expect(await page.content()).not.toContain(p.phone);
  expect(await page.content()).not.toContain(p.email);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  await expect(page.getByText(/Συνδέσου|σύνδεση/i).last()).toBeVisible();
  expect(await page.content()).not.toContain(p.phone);
});

test("Ε4 booking asks for sign-in", async ({ page }) => {
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await expect(page.locator("#booking-date")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Σύνδεση|Συνδέσου/ }).last()).toBeVisible();
});

test("Ε5 private pages send a visitor to sign-in", async ({ page }) => {
  for (const path of ["/dashboard", "/my-bookings", "/profile", "/admin", "/favorites"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login|\/$/);
  }
});

test("Ε6 the contact form reaches us", async ({ page }) => {
  // A message of an earlier run on the same copy would count too
  await must(root.from("contact_messages").delete().eq("email", "episkeptis@trustia.test").select("id"));
  await page.goto("/contact");
  const form = page.locator("form").filter({ has: page.locator("textarea") });
  await form.locator("input[type=text]").first().fill("Δοκιμή Επισκέπτη");
  await form.locator("input[type=email]").fill("episkeptis@trustia.test");
  await form.locator("input[type=text]").nth(1).fill("Ερώτηση");
  await form.locator("textarea").fill("Καλησπέρα, αυτή είναι μια δοκιμή.");
  await form.locator("button[type=submit]").click();
  await expect.poll(async () =>
    (await must(root.from("contact_messages").select("id").eq("email", "episkeptis@trustia.test"))).length).toBe(1);
});
