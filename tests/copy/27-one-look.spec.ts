// tests/copy/27-one-look.spec.ts
// The rules of "ONE LOOK" in app/globals.css that a machine can check:
// the doorbell of the results, and the search on the first screen of a phone.
import { cleanSlate, customerId, expect, must, pro, root, test } from "./lib";

test.beforeEach(cleanSlate);
const RESULTS = "/services?location=Αθήνα";

test("Ν1 the doorbell asks a visitor to sign in, and the number is nowhere in the page", async ({ page }) => {
  await page.goto(RESULTS);
  const bells = page.getByRole("button", { name: /^Τηλέφωνο: / });
  await expect(bells.first()).toBeVisible();
  expect(await bells.count()).toBeGreaterThanOrEqual(3); // other stories may have added people
  await bells.first().click();
  // By name: the closed menu is a dialog too
  await expect(page.getByRole("dialog", { name: /Σύνδεση/ })).toBeVisible();
  expect(await page.content()).not.toMatch(/210000000\d/);
});

test("Ν2 a customer presses the doorbell and gets that person's number, without leaving the list", async ({ as }) => {
  const page = await as("customer");
  await page.goto(RESULTS);
  const row = page.locator("article", { hasText: "Ελένη" });
  await expect(row).toBeVisible();
  const all = await page.getByRole("button", { name: /^Τηλέφωνο: / }).count();
  await row.getByRole("button", { name: /^Τηλέφωνο: / }).click();
  await expect(row.getByRole("link", { name: "2100000002" })).toHaveAttribute("href", "tel:2100000002");
  await expect(page).toHaveURL(/\/services/);
  // The others keep theirs
  await expect(page.getByRole("button", { name: /^Τηλέφωνο: / })).toHaveCount(all - 1);
});

test("Ν3 under a name stands the newest written review, also when it is a bad one", async ({ page }) => {
  const { id } = await pro("pro2");
  const review = async (who: "customer" | "customer2", rating: number, text: string, created_at: string) =>
    must(root.from("reviews").insert({ professional_id: id, customer_id: await customerId(who), rating, text, type: "user", created_at }).select("id"));
  await review("customer", 5, "Παλιά και καλή", "2026-01-01T10:00:00Z");
  await review("customer2", 1, "Νέα και κακή", "2026-02-01T10:00:00Z");
  await page.goto(RESULTS);
  const row = page.locator("article", { hasText: "Ελένη" });
  await expect(row).toBeVisible();
  const all = await page.getByRole("button", { name: /^Τηλέφωνο: / }).count();
  await expect(row).toContainText("Νέα και κακή");
  await expect(row).not.toContainText("Παλιά και καλή");
});

test("Ν4 on a phone the whole search is on the first screen", async ({ browser }) => {
  const context = await browser.newContext({ locale: "el-GR", viewport: { width: 375, height: 667 } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Αναζήτηση" }).first()).toBeInViewport({ ratio: 1 });
  await context.close();
});
