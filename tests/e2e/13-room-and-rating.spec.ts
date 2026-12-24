// =============================================================
// tests/e2e/13-room-and-rating.spec.ts
// =============================================================
// The painted renovation on the home page and the rating example on
// the review rules page: both must answer to mouse and keyboard, and
// stay usable without motion.
// =============================================================

import { test, expect } from "./fixtures";

test.describe("The renovation", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" }); // it waits for the visitor
    await page.goto("/");
    await page.locator(".room-frame").scrollIntoViewIfNeeded();
  });

  test("a stage button shows the stage and its professional", async ({ page }) => {
    const room = page.locator(".room");
    await expect(async () => {
      await room.getByRole("button", { name: "Βάψιμο" }).click();
      await expect(room.getByRole("link")).toHaveAttribute("href", /category=painter/, { timeout: 1000 });
    }).toPass();
    await expect(room.getByRole("slider")).toHaveValue("3");
  });

  test("one arrow key, one stage", async ({ page }) => {
    const slider = page.locator(".room").getByRole("slider");
    await expect(async () => {
      await slider.focus();
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowRight");
      await expect(slider).toHaveAttribute("aria-valuetext", "Σχέδιο, Αρχιτέκτονας", { timeout: 1000 });
    }).toPass();
    await expect(slider).toHaveValue("1");
  });
});

test("changing the stars changes the rating", async ({ page }) => {
  await page.goto("/reviews-policy");
  const example = page.locator(".weights");
  // (2 × 5 + 1 × 4 + 0.5 × 1) / 3.5 = 4.1
  await expect(example.locator("strong")).toHaveText("4,1");
  await expect(async () => {
    await example.locator("fieldset").first().getByRole("button", { name: "1 από 5 αστέρια" }).click();
    // (2 × 1 + 4 + 0.5) / 3.5 = 1.9
    await expect(example.locator("strong")).toHaveText("1,9", { timeout: 1000 });
  }).toPass();
});
