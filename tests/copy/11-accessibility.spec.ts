// =============================================================
// tests/copy/11-accessibility.spec.ts
// =============================================================
// For people who use the keyboard, a screen reader or large letters:
//   Κ1  the first Tab leads past the menu, straight to the page
//   Κ2  the closed phone menu is out of the way; open, it keeps the focus
//   Κ3  a window over the page takes the focus and gives it back
//   Κ4  the filter "available today" works without a mouse
//   Κ5  one <main> and one main heading per page, a name on every field
//   Κ6  letters twice as big do not push the page sideways
// =============================================================

import { test, expect, pro } from "./lib";

const PHONE = { width: 390, height: 844 };

test("Κ1 Tab: μετάβαση στο περιεχόμενο", async ({ page }) => {
  await page.goto("/contact");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Μετάβαση στο περιεχόμενο" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();
});

test("Κ2 μενού κινητού με το πληκτρολόγιο", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/contact");
  const menu = page.locator("[role=dialog][aria-label='Μενού πλοήγησης']");
  const button = page.locator("header").getByRole("button", { name: "Άνοιγμα μενού" });
  await expect(menu).toHaveAttribute("inert", "");
  // The page may still be waking up: press until the menu answers
  await expect(async () => {
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(menu).not.toHaveAttribute("inert", "", { timeout: 1000 });
  }).toPass();
  // More presses than the menu has stops: the focus must go round inside it
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press("Tab");
    expect(await menu.evaluate((m) => m.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("inert", "");
  await expect(button).toBeFocused();
});

test("Κ3 παράθυρο σύνδεσης: παίρνει και επιστρέφει το focus", async ({ page }) => {
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  const opener = page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first();
  const dialog = page.locator("[role=dialog][aria-modal=true]:not([inert])");
  await expect(async () => {
    // A second press behind an opening window would open it again after Escape,
    // so press only while it is closed, and give a slow answer time to arrive
    if (!(await dialog.isVisible())) {
      await opener.focus();
      await page.keyboard.press("Enter");
    }
    await expect(dialog).toBeVisible({ timeout: 5000 });
  }).toPass();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("Κ4 «διαθέσιμοι σήμερα» χωρίς ποντίκι", async ({ page }) => {
  await page.goto("/services?category=plumber");
  const toggle = page.getByRole("switch").first();
  await expect(async () => {
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(page).toHaveURL(/available=1/, { timeout: 2000 });
  }).toPass();
});

test("Κ5 επικεφαλίδες και ονόματα πεδίων", async ({ page }) => {
  for (const path of ["/", "/services", "/professionals", "/professionals/pricing", "/how-it-works", "/contact", "/login", "/register", "/register/professional", "/en/register/professional"]) {
    await page.goto(path);
    await expect(page.locator("main"), path).toHaveCount(1);
    await expect(page.locator("h1"), path).toHaveCount(1);
    const nameless = await page.locator("main :is(input:not([type=hidden]), select, textarea)").evaluateAll((fields) =>
      (fields as HTMLInputElement[]).filter((f) => !f.labels?.length && !f.getAttribute("aria-label") && !f.getAttribute("aria-labelledby")).map((f) => f.outerHTML.slice(0, 80)));
    expect(nameless, path).toEqual([]);
  }
});

test("Κ6 διπλάσια γράμματα στο κινητό", async ({ page }) => {
  await page.setViewportSize(PHONE);
  for (const path of ["/", "/services", "/professionals", "/professionals/pricing", "/how-it-works", "/register/professional", `/professional/${(await pro("pro")).slug}`]) {
    await page.goto(path);
    await page.addStyleTag({ content: "html { font-size: 32px !important; }" });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: path }).toBeLessThanOrEqual(0);
  }
});

test("Κ7 the header fits every width, signed out and signed in", async ({ page, as }) => {
  for (const visitor of [page, await as("pro")]) {
    await visitor.goto("/professionals");
    await visitor.waitForTimeout(500); // the bell and the name arrive after the page
    for (const width of [320, 390, 640, 767, 768, 800, 840, 1023, 1024, 1060, 1100, 1280]) {
      await visitor.setViewportSize({ width, height: 700 });
      const over = await visitor.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
