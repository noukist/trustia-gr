// Less to read and fewer choices (the stranger's review of 24 December 2026).
// Each story is a thing that was removed: it fails if the thing comes back.
import { test, expect, pro } from "./lib";
import { isWorkingPage } from "../../lib/working-pages";
import { formatDuration, formatEuro } from "../../lib/service-format";

test("Ξ1 the sign-in wall offers no Facebook while it is switched off, and speaks to one person", async ({ page }) => {
  await page.goto(`/professional/${(await pro("pro3")).slug}`);
  await page.getByRole("button", { name: /Τηλέφωνο|Εμφάνιση τηλεφώνου/ }).first().click();
  const wall = page.getByRole("dialog");
  await expect(wall.getByRole("heading", { name: "Σύνδεση ή δωρεάν εγγραφή" })).toBeVisible();
  await expect(wall.getByText("Μπες στον λογαριασμό σου για να δεις το τηλέφωνο.")).toBeVisible();
  await expect(wall.getByRole("button", { name: /Google/ })).toBeVisible();
  await expect(wall.getByRole("button", { name: /Facebook/ })).toHaveCount(0);
  await expect(wall.getByText(/Συνδεθείτε|δείτε/)).toHaveCount(0);
});

test("Ξ2 working pages end in one line, the other pages keep the whole footer", async ({ page, as }) => {
  for (const path of ["/login", "/register", "/register/professional"]) {
    await page.goto(path);
    const footer = page.locator("footer");
    await expect(footer).toHaveClass(/short-footer/);
    await expect(footer.getByRole("link")).toHaveCount(3); // terms, privacy, help
    await expect(footer.getByRole("link", { name: "Όροι Χρήσης" })).toBeVisible();
  }
  await page.goto("/contact");
  await expect(page.locator("footer")).not.toHaveClass(/short-footer/);
  await expect(page.locator("footer").getByRole("link", { name: "Υδραυλικός" })).toBeVisible();

  const boss = await as("pro");
  await boss.goto("/dashboard");
  await expect(boss.locator("footer")).toHaveClass(/short-footer above-tabs/);

  // A page whose name only begins like a working page is not one
  expect(isWorkingPage("/register/professional")).toBe(true);
  expect(isWorkingPage("/dashboard/card")).toBe(true);
  expect(isWorkingPage("/administrators")).toBe(false);
  expect(isWorkingPage("/")).toBe(false);
});

test("Ξ3 a trade without a licence rule gets one line, not a card that says nothing was checked", async ({ page }) => {
  await page.goto(`/professional/${(await pro("pro3")).slug}`); // house cleaning
  await expect(page.getByRole("heading", { name: "Τι έχουμε ελέγξει" })).toHaveCount(0);
  await expect(page.getByText(/Δεν έχουμε ελέγξει έγγραφα, ταυτότητα ή ασφάλιση/)).toBeVisible();
  await page.goto(`/professional/${(await pro("pro")).slug}`); // plumber: the licence is worth a card
  await expect(page.getByRole("heading", { name: "Τι έχουμε ελέγξει" })).toBeVisible();
});

test("Ξ4 the page for professionals asks for no choice of months; the prices page still does", async ({ page }) => {
  await page.goto("/professionals");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText(/Όταν τελειώσουν οι δωρεάν μήνες/).first()).toBeVisible();
  await expect(page.getByText(/12 για τους πρώτους 150/)).toHaveCount(1); // once, in the banner
  await page.getByRole("link", { name: "Για 3 ή 6 μήνες; Δες όλες τις τιμές" }).first().click();
  await expect(page).toHaveURL(/\/professionals\/pricing/);
  await expect(page.getByRole("radio").first()).toBeVisible();
});

test("Ξ5 a service takes the same time and costs the same in the profile and in the booking form", async ({ as }) => {
  expect(formatDuration(180, "el")).toBe("3 ώρες");
  expect(formatDuration(60, "el")).toBe("1 ώρα");
  expect(formatDuration(45, "el")).toBe("45 λεπτά");
  expect(formatDuration(90, "en")).toBe("1h 30m");
  expect(formatEuro(50)).toBe("€50");
  expect(formatEuro(12.5)).toBe("€12.50");

  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro")).slug}`); // full calendar
  await page.getByRole("button", { name: /Ραντεβού|Κράτηση Online/ }).first().click();
  const form = page.getByRole("dialog");
  await expect(form.getByText(/\d+ λεπτά|\d+ ώρ/).first()).toBeVisible();
  await expect(form.getByText(/€\d+\.00/)).toHaveCount(0);
});
