// The electrician's workbench on the page for professionals:
// components/professionals/WorkbenchStory.tsx
import { test, expect } from "./fixtures";

test("the sheet goes from no reviews to a trusted name", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // it waits for the visitor
  await page.goto("/professionals");
  const bench = page.locator(".bench");
  await bench.scrollIntoViewIfNeeded();
  await expect(bench.getByText("Παράδειγμα", { exact: true })).toBeVisible();
  await expect(bench.getByText("Καμία κριτική ακόμα")).toBeVisible();

  await bench.getByRole("button", { name: "Γνωστό όνομα" }).click();
  await expect(bench.getByText("23 κριτικές")).toBeVisible({ timeout: 15_000 });
  await expect(bench.locator("blockquote")).toHaveCount(2);

  // From the keyboard: one arrow key, one moment
  await bench.getByRole("slider").press("ArrowLeft");
  await expect(bench.getByText("1 κριτική", { exact: true })).toBeVisible({ timeout: 15_000 });
});
