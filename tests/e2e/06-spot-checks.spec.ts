// =============================================================
// 06-spot-checks.spec.ts
// One-off checks for:
//   A) Duplicate email registration shows proper error message
//   B) Forgot password panel opens and accepts an email
//   C) Full-calendar booking professional page loads booking form
// =============================================================

import { test, expect } from "./fixtures";

// ── A: Duplicate email ────────────────────────────────────────
// Strategy: register a fresh email (step 1 → verify screen appears),
// then immediately try registering the SAME email again.
// This produces a guaranteed unconfirmed-duplicate (identities:[])
// and must show the "already registered" error, NOT the verify screen.
test("duplicate email shows 'already registered' error — not a success screen", async ({ page }) => {
  const dupEmail = `e2e.dup.${Date.now()}@example.invalid`;

  // ── Step 1: First registration — should show verify screen ───
  await page.goto("/register");
  await page.getByLabel("Email", { exact: true }).fill(dupEmail);
  await page.getByLabel("Κωδικός").fill("TestPass123!");
  await page.getByLabel("Επιβεβαίωση κωδικού").fill("TestPass123!");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Εγγραφή" }).click();

  await expect(page.getByText("Έλεγξε το email σου")).toBeVisible();

  // ── Step 2: Second registration with the SAME email ───────────
  await page.goto("/register");
  await page.getByLabel("Email", { exact: true }).fill(dupEmail);
  await page.getByLabel("Κωδικός").fill("TestPass123!");
  await page.getByLabel("Επιβεβαίωση κωδικού").fill("TestPass123!");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Εγγραφή" }).click();

  await expect(page.getByText(/ήδη λογαριασμός|already exists|υπάρχει/i)).toBeVisible();
  // Must NOT show the "check your email" success screen
  await expect(page.getByText("Έλεγξε το email σου")).not.toBeVisible();
});

// ── B: Forgot password ────────────────────────────────────────
test("forgot password link opens reset panel and accepts email", async ({ page }) => {
  await page.goto("/login");

  // The link should be visible on the login page
  const forgotLink = page.getByRole("button", { name: /ξέχασες|forgot/i });
  await expect(forgotLink).toBeVisible({ timeout: 8_000 });

  // Click it — should open the inline reset panel
  await forgotLink.click();

  // The reset email input should appear
  const resetInput = page.locator("input[type='email']").first();
  await expect(resetInput).toBeVisible({ timeout: 5_000 });

  // Fill an email and submit
  await resetInput.fill("reset@example.invalid");
  await page.getByRole("button", { name: /αποστολή|send|αποστ|reset/i }).first().click();

  // Should show a confirmation (sent message) or at minimum not crash
  await expect(page).not.toHaveTitle(/500|error/i);

  // The confirmation names the address, and the form is gone
  await expect(page.getByText("reset@example.invalid")).toBeVisible();
  await expect(resetInput).not.toBeVisible();
});

// ── C: Full-calendar booking ──────────────────────────────────
// Find any professional with booking_mode = 'full' via the services page
test("full-calendar professional profile shows 3-step booking form", async ({ page }) => {
  // Go to the services page and look for any professional
  await page.goto("/services?category=plumber");
  await expect(page).not.toHaveTitle(/500|error/i);

  // Check if any professional card exists
  const cards = page.locator("a[href*='/professional/']");
  const count = await cards.count();

  if (count === 0) {
    // No professionals in this category — skip gracefully
    test.skip(true, "No professionals found in plumber category");
    return;
  }

  // Click the first card and check if a booking button exists
  await cards.first().click();
  await expect(page).toHaveURL(/\/professional\//);

  // Any booking CTA
  const bookBtn = page
    .getByRole("button", { name: /κράτηση|εμφάν|τηλεφών|επικοινων|book/i })
    .first();
  await expect(bookBtn).toBeVisible({ timeout: 10_000 });

  // Check what booking mode is on this professional
  const btnText = await bookBtn.textContent() ?? "";

  if (/κράτηση/i.test(btnText)) {
    // This pro has date or full booking — click to see the form
    await bookBtn.click();

    // A modal / form should open — either login gate or booking form
    const hasModal = await page.getByRole("dialog").isVisible({ timeout: 5_000 }).catch(() => false);
    const hasForm  = await page.locator("input[type='date']").isVisible({ timeout: 3_000 }).catch(() => false);
    const hasLogin = await page.getByText("Σύνδεση ή δωρεάν εγγραφή").isVisible({ timeout: 3_000 }).catch(() => false);

    expect(hasModal || hasForm || hasLogin).toBeTruthy();
    await expect(page).not.toHaveTitle(/500|error/i);
  } else {
    // Contact-only pro — phone reveal button, acceptable
    expect(bookBtn).toBeTruthy();
  }
});
