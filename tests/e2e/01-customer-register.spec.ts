// =============================================================
// 01-customer-register.spec.ts
// Scenario: Customer registers with email
// =============================================================
// Happy path:
//   Fill form → submit → see "check your email" success screen
//
// Edge cases:
//   - Password too short         → inline error
//   - Passwords don't match      → inline error
//   - Terms not accepted         → inline error
//   - Already registered email   → inline error (not a crash)
// =============================================================

import { test, expect, TAKEN_EMAIL } from "./fixtures";
import { registerCustomer } from "./helpers";

// No account is created: fixtures.ts answers in place of Supabase
const UNIQUE_EMAIL = `e2e.reg.${Date.now()}@example.invalid`;
const PASSWORD = "TestPass123!";

test.describe("Customer registration", () => {

  test("happy path — valid email shows the verify screen", async ({ page }) => {
    await registerCustomer(page, UNIQUE_EMAIL, PASSWORD);

    await expect(page).not.toHaveTitle(/500|server error/i);
    await expect(page.getByText("Έλεγξε το email σου")).toBeVisible();
  });

  test("short password shows error", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Email", { exact: true }).fill(`short.${Date.now()}@example.invalid`);
    await page.getByLabel("Κωδικός").fill("abc");
    await page.getByLabel("Επιβεβαίωση κωδικού").fill("abc");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Εγγραφή" }).click();

    // Either browser validation or custom error should appear
    const passwordInput = page.getByLabel("Κωδικός");
    const isInvalid = await passwordInput.evaluate(
      (el: HTMLInputElement) => !el.validity.valid
    );
    if (!isInvalid) {
      // Custom error banner
      await expect(page.getByRole("alert")).toBeVisible({ timeout: 5_000 });
    }
    // Either way, we should NOT see the success screen
    await expect(page.getByText("Έλεγξε το email σου")).not.toBeVisible();
  });

  test("mismatched passwords shows error", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Email", { exact: true }).fill(`mismatch.${Date.now()}@example.invalid`);
    await page.getByLabel("Κωδικός").fill("TestPass123!");
    await page.getByLabel("Επιβεβαίωση κωδικού").fill("DifferentPass123!");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Εγγραφή" }).click();

    // Use .first() — Next.js route announcer also has role="alert"
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText("Έλεγξε το email σου")).not.toBeVisible();
  });

  test("terms not accepted blocks submission", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Email", { exact: true }).fill(`terms.${Date.now()}@example.invalid`);
    await page.getByLabel("Κωδικός").fill(PASSWORD);
    await page.getByLabel("Επιβεβαίωση κωδικού").fill(PASSWORD);
    // Do NOT check the terms checkbox
    await page.getByRole("button", { name: "Εγγραφή" }).click();

    // Should show a GDPR error or browser required-field validation
    const hasAlert = await page.getByRole("alert").isVisible().catch(() => false);
    const hasRequired = await page.evaluate(() => {
      const cb = document.querySelector<HTMLInputElement>("input[type=checkbox][required]");
      return cb ? !cb.validity.valid : false;
    });
    expect(hasAlert || hasRequired).toBeTruthy();
    await expect(page.getByText("Έλεγξε το email σου")).not.toBeVisible();
  });

  test("already registered email shows error — not a crash", async ({ page }) => {
    await registerCustomer(page, TAKEN_EMAIL, PASSWORD);

    await expect(page).not.toHaveTitle(/500|error/i);
    await expect(page.getByText(/ήδη λογαριασμός|υπάρχει/i)).toBeVisible();
    await expect(page.getByText("Έλεγξε το email σου")).not.toBeVisible();
  });
});
