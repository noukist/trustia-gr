// =============================================================
// tests/e2e/09-consent-texts.spec.ts
// =============================================================
// The text people agree to is in two places: lib/consent.ts (what the
// page shows) and consent_texts in the database (what we can prove).
// They must be the same, letter for letter.
// =============================================================

import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { OFFERS_TEXT } from "../../lib/consent";

test("the consent text on the page is the one in the database", () => {
  const folder = path.join(__dirname, "../../supabase/migrations");
  const sql    = readdirSync(folder).map((f) => readFileSync(path.join(folder, f), "utf8")).join("\n");
  const quote  = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const row    = new RegExp(`\\(${quote(OFFERS_TEXT.id)}, 'offers',\\s*('(?:[^']|'')*'),\\s*('(?:[^']|'')*')\\)`).exec(sql);

  expect(row, `no row ${OFFERS_TEXT.id} in consent_texts`).not.toBeNull();
  expect(row![1]).toBe(quote(OFFERS_TEXT.el));
  expect(row![2]).toBe(quote(OFFERS_TEXT.en));
});

test("the sign-up form shows that text, with the box empty", async ({ page }) => {
  await page.goto("/register");
  const box = page.getByRole("checkbox", { name: OFFERS_TEXT.el });
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();
});
