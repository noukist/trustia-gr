// =============================================================
// tests/copy/33-place-field.spec.ts
// =============================================================
// Το πεδίο «Πού;»: what it suggests while somebody is still typing, in
// every page that has it, with the keyboard and on a phone. The copy has
// no key for Google, just as the live site gets no answer from it.
// =============================================================

import type { Page } from "@playwright/test";
import { cleanSlate, day, expect, must, pro, root, test } from "./lib";

const PHONE = { width: 375, height: 667 };
const field = (page: Page) => page.locator("[data-location-autocomplete] input").first();
const options = (page: Page) => page.getByRole("option");

// What is typed → what must be among the suggestions, the first one first
const TYPED: [string, ...string[]][] = [
  // Two or three letters, in every way people write them
  ["ΘΕ", "Θεσσαλονίκη", "Θέρμη"], ["THE", "Θεσσαλονίκη", "Θέρμη"], ["the", "Θεσσαλονίκη", "Θέρμη"], ["The", "Θεσσαλονίκη", "Θέρμη"],
  ["8e", "Θεσσαλονίκη", "Θέρμη"], ["θερ", "Θέρμη"], ["ΘΕΡ", "Θέρμη"], ["ther", "Θέρμη"], ["πε", "Πειραιάς", "Περιστέρι"], ["ch", "Χαλάνδρι", "Χανιά"],
  // The keyboard was in the other language
  ["ΤΗΕ", "Θεσσαλονίκη", "Θέρμη"], ["uermh", "Θέρμη"],
  // Half of a double letter: "τουμπ" was understood, "τουμ" was not
  ["τουμ", "Τούμπα"], ["tum", "Τούμπα"], ["toump", "Τούμπα"], ["αμ", "Αμπελόκηποι"], ["am", "Αμπελόκηποι"],
  // Whole names: the place itself before its side of the city
  ["θερμη", "Θέρμη", "Θέρμη και χωριά"], ["THERMI", "Θέρμη", "Θέρμη και χωριά"], ["Αθήνα", "Αθήνα"], ["athens", "Αθήνα"], ["salon", "Θεσσαλονίκη"], ["γιαννεν", "Ιωάννινα"],
  // The name and where it is
  ["Θέρμη Θεσσαλονίκης", "Θέρμη"], ["thermi thess", "Θέρμη"], ["αγία παρασκευή αθήνα", "Αγία Παρασκευή"], ["Λακκιά, Δήμος Θέρμης", "Λακκιά"],
  // One wrong letter
  ["καλαμρια", "Καλαμαριά"], ["kordelo", "Κορδελιό"],
];

test("Υ1 γράφω δύο τρία γράμματα, όπως να 'ναι, και βγαίνει το μέρος που εννοώ", async ({ request }) => {
  for (const [typed, first, ...rest] of TYPED) {
    const { places } = await (await request.get(`/api/villages?q=${encodeURIComponent(typed)}`)).json() as { places: { name: string }[] };
    const names = places.map((p) => p.name);
    expect.soft(names[0], typed).toContain(first);
    for (const name of rest) expect.soft(names, typed).toContain(name);
  }
  // No place at all: nothing is suggested
  for (const typed of ["θ", "6912345678", "οδός Τσιμισκή 12", "ζζζζζζ"]) {
    expect.soft((await (await request.get(`/api/villages?q=${encodeURIComponent(typed)}`)).json()).places, typed).toEqual([]);
  }
});

for (const [device, viewport] of [["κινητό", PHONE], ["υπολογιστή", { width: 1280, height: 800 }]] as const) {
  test(`Υ2 αρχική, σε ${device}: γράφω THE, βλέπω Θεσσαλονίκη και Θέρμη, διαλέγω Θέρμη και βγαίνουν όσοι πάνε εκεί`, async ({ page }) => {
    const { id, slug } = await pro("pro2");
    await must(root.from("professional_areas").delete().eq("professional_id", id).select("area_id"));
    await must(root.from("professional_areas").insert({ professional_id: id, area_id: "thermi" }).select("area_id"));
    try {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await field(page).click();
      await field(page).pressSequentially("THE", { delay: 60 });
      await expect(options(page).nth(0)).toContainText("Θεσσαλονίκη");
      await expect(options(page).nth(1)).toContainText("Θέρμη");
      // Both can be read without scrolling, and nothing sticks out of the page
      for (const i of [0, 1]) await expect(options(page).nth(i)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await options(page).nth(1).click();
      await expect(field(page)).toHaveValue("Θέρμη, Θεσσαλονίκη");
      await expect(options(page)).toHaveCount(0);

      await page.goto("/services?category=electrician");
      const ask = page.getByRole("region", { name: "Πού;" });
      await ask.getByRole("combobox").fill("THE");
      await ask.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
      await expect(page).toHaveURL(/placeId=own-thermi(&|$)/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Θέρμη");
      await expect(page.locator(`a[href*="${slug}"]`).first()).toBeVisible();
    } finally {
      await must(root.from("professional_areas").delete().eq("professional_id", id).select("area_id"));
    }
  });
}

test("Υ3 μόνο με το πληκτρολόγιο: βελάκια, Enter, Escape, και Tab με ολόκληρο το όνομα", async ({ page }) => {
  await page.goto("/");
  await field(page).focus();
  await page.keyboard.type("the");
  await expect(options(page).first()).toBeVisible();
  // To the last one: the list follows, so that the chosen one is always seen
  const count = await options(page).count();
  for (let i = 0; i < count; i++) await page.keyboard.press("ArrowDown");
  await expect(options(page).nth(count - 1)).toHaveAttribute("aria-selected", "true");
  await expect(options(page).nth(count - 1)).toBeInViewport({ ratio: 0.9 });
  for (let i = 0; i < count - 2; i++) await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(field(page)).toHaveValue("Θέρμη, Θεσσαλονίκη");

  await field(page).fill("the");
  await expect(options(page).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options(page)).toHaveCount(0);

  // Quickly on to the next field, before or after the answer: a whole name is still chosen
  for (const wait of [0, 600]) {
    await field(page).fill("");
    await field(page).pressSequentially("thermi");
    await page.waitForTimeout(wait);
    await page.keyboard.press("Tab");
    await expect(field(page), `${wait} ms`).toHaveValue("Θέρμη, Θεσσαλονίκη");
    await expect(options(page)).toHaveCount(0);
  }
});

test("Υ4 μισό όνομα και αναζήτηση: η σελίδα ρωτά ποιο μέρος εννοώ", async ({ page }) => {
  await page.goto(`/services?category=electrician&location=${encodeURIComponent("θερ")}`);
  await expect(page.getByText("Ποιο είναι το δικό σου;")).toBeVisible();
  await page.getByRole("link", { name: /^Θέρμη(, Θεσσαλονίκη)?$/ }).click();
  await expect(page).toHaveURL(/placeId=own-thermi(&|$)/);
});

test("Υ5 φίλτρα στα αποτελέσματα: το Enter παίρνει την πρώτη πρόταση", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/services?category=electrician");
  const input = page.getByPlaceholder("Αναζήτηση περιοχής…");
  await input.fill("ther");
  await expect(options(page).first()).toContainText("Θέρμη");
  await input.press("Enter");
  await expect(page).toHaveURL(/placeId=own-thermi(&|$)/);
});

test("Υ6 εγγραφή επαγγελματία, σε κινητό: THE και στην πόλη και στις περιοχές", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/register/professional?category=plumber");
  const next = page.getByRole("button", { name: "Επόμενο" });
  await next.click();
  await next.click();
  const city = page.getByPlaceholder("π.χ. Θεσσαλονίκη");
  await city.fill("THE");
  await page.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
  await expect(city).toHaveValue("Θέρμη, Θεσσαλονίκη");
  // The same letters find the same places where the areas are chosen
  await page.getByLabel("Βρες μια περιοχή").fill("THE");
  const found = page.getByRole("group", { name: "Αποτελέσματα" });
  await expect(found.getByRole("button", { name: /^Θέρμη/ }).first()).toBeVisible();
});

test("Υ7 πίνακας επαγγελματία και αίτημα πελάτη: THE βγάζει Θέρμη", async ({ as }) => {
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=profile");
  await field(nikos).fill("THE");
  await nikos.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
  await expect(field(nikos)).toHaveValue("Θέρμη, Θεσσαλονίκη"); // not saved

  const maria = await as("customer");
  await maria.goto(`/professional/${(await pro("pro2")).slug}`);
  await maria.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  const where = maria.getByPlaceholder("Χωριό ή περιοχή");
  await where.fill("THE");
  await maria.getByRole("option", { name: /^Θέρμη\s*Θεσσαλονίκη/ }).click();
  await expect(where).toHaveValue("Θέρμη, Θεσσαλονίκη");
  await maria.locator("#booking-date").fill(day(3)); // the place stays while the rest is filled in
  await expect(where).toHaveValue("Θέρμη, Θεσσαλονίκη");
});

test("Υ8 η Google αρνείται ή αργεί: οι προτάσεις βγαίνουν από τη δική μας λίστα", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/places?*", async (route) => { asked++; await route.fulfill({ status: 403, json: { error: "REQUEST_DENIED" } }); });
  await page.goto("/");
  await field(page).fill("THE");
  await expect(options(page).nth(1)).toContainText("Θέρμη", { timeout: 2000 });
  expect(asked, "not asked for what we know").toBe(0);
  // What nobody knows: no list, no error, and the typed text still counts
  await field(page).fill("οδός Τσιμισκή 12");
  await expect.poll(() => asked).toBe(1);
  await expect(options(page)).toHaveCount(0);
  await field(page).press("Enter");
  await expect(page).toHaveURL(/services\?/);
});

// The second height is what a phone leaves when its keyboard is open. Only the size: the copy has no real keyboard.
for (const [state, height] of [["χωρίς πληκτρολόγιο", 664], ["με όσο χώρο αφήνει το πληκτρολόγιο", 400]] as const) {
  test(`Υ9 σε κινητό, ${state}: οι προτάσεις φαίνονται ολόκληρες, πουθενά πίσω από κουμπιά`, async ({ page, as }) => {
    /** Types, and looks at what a finger would touch at each of the first places */
    const inSight = async (on: Page, where: string, input = field(on)) => {
      await input.fill("Θερμ");
      await expect.soft(options(on).nth(1), where).toBeVisible();
      for (const i of [0, 1]) {
        await expect.configure({ soft: true }).poll(() => options(on).nth(i).evaluate((o) => {
          const { left, right, top, bottom } = o.getBoundingClientRect(), x = (left + right) / 2;
          return [top + 3, bottom - 3].every((y) => o.contains(document.elementFromPoint(x, y)));
        }), { message: `${where}, place ${i + 1}` }).toBe(true);
      }
      // What is being typed stays in sight too
      await expect.poll(() => input.evaluate((f) => { const b = f.getBoundingClientRect(); return f.contains(document.elementFromPoint(b.left + 60, b.top + b.height / 2)); }), { message: `${where}, the field` }).toBe(true);
    };
    const size = { width: 390, height };
    await page.setViewportSize(size);
    await page.goto("/");
    await inSight(page, "home");
    await page.goto("/services?category=electrician");
    await inSight(page, "Πού;", page.getByRole("region", { name: "Πού;" }).getByRole("combobox"));
    await page.goto("/services?category=electrician&rating=1"); // with few names a phone shows the filters only while one is on
    await page.getByRole("button", { name: /Φίλτρα/ }).filter({ visible: true }).first().click();
    await inSight(page, "filters", page.getByPlaceholder("Αναζήτηση περιοχής…").filter({ visible: true }));
    await page.goto("/register/professional?category=plumber");
    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Επόμενο" }).click();
    await inSight(page, "registration", page.getByPlaceholder("π.χ. Θεσσαλονίκη"));

    const nikos = await as("pro");
    await nikos.setViewportSize(size);
    await nikos.goto("/dashboard?tab=profile");
    await inSight(nikos, "profile editor");
    const maria = await as("customer");
    await maria.setViewportSize(size);
    await maria.goto(`/professional/${(await pro("pro2")).slug}`);
    await maria.getByRole("button", { name: "Ραντεβού", exact: true }).filter({ visible: true }).first().click();
    await inSight(maria, "booking form", maria.getByPlaceholder("Χωριό ή περιοχή"));
    // The other form, with service, day and hour. Its title stays on top while it scrolls
    await cleanSlate();
    await maria.goto(`/professional/${(await pro("pro")).slug}`);
    await maria.getByRole("button", { name: /ραντεβού|κράτηση/i }).filter({ visible: true }).first().click();
    await maria.getByRole("checkbox").first().check();
    await maria.getByRole("button", { name: /Επόμενο/ }).click();
    await maria.locator("input[type=date]").fill(day(4));
    await maria.getByRole("button", { name: "11:00", exact: true }).click();
    await maria.getByRole("button", { name: /Επόμενο/ }).click();
    await inSight(maria, "form with hours", maria.getByPlaceholder("Χωριό ή περιοχή"));
  });
}
