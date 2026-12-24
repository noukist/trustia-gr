// The site's words match what it does (services, business page, texts)
import { test, expect, pro, root, must } from "./lib";
const price = async (name: string) =>
  (await must(root.from("professional_services").select("price").eq("professional_id", (await pro("pro")).id).eq("name_el", name).is("deleted_at", null))) as { price: number }[];

test.afterAll(async () => {
  const id = (await pro("pro")).id;
  await root.from("professional_services").delete().eq("professional_id", id).neq("name_el", "Επίσκεψη και έλεγχος");
  await root.from("business_pages").delete().eq("professional_id", id);
});

test("Λ1 add a service with an empty price: saved as free, and the visitor reads it", async ({ as, page }) => {
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=profile");
  await boss.getByRole("button", { name: "Νέα Υπηρεσία" }).click();
  await boss.getByPlaceholder("π.χ. Κούρεμα ανδρικό").pressSequentially("Εκτίμηση στον χώρο");
  await boss.getByPlaceholder("π.χ. 20").locator("xpath=ancestor::div[4]").getByRole("button", { name: "Αποθήκευση", exact: true }).click();
  await boss.waitForTimeout(2500);
  expect(await price("Εκτίμηση στον χώρο")).toEqual([{ price: 0 }]);
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await expect(page.getByText("Δωρεάν", { exact: true }).first()).toBeVisible();
});

test("Λ2 empty the price of a service that has one", async ({ as }) => {
  await must(root.from("professional_services").insert({ professional_id: (await pro("pro")).id, name_el: "Αλλαγή βρύσης", duration_minutes: 60, price: 35, sort_order: 5 }).select("id"));
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=profile");
  await boss.getByText("Αλλαγή βρύσης").locator("xpath=ancestor::div[.//button][1]").getByRole("button").first().click();
  const box = boss.getByPlaceholder("π.χ. 20");
  await expect(box).toHaveValue("35");
  const save = box.locator("xpath=ancestor::div[4]").getByRole("button", { name: "Αποθήκευση", exact: true });
  // Not a price: it says so and saves nothing
  await box.fill("");
  await box.pressSequentially("-5");
  await save.click();
  await expect(boss.getByText(/Γράψε την τιμή με αριθμό/)).toBeVisible();
  await box.fill("");
  await box.pressSequentially("e");
  await save.click();
  await expect(boss.getByText(/Γράψε την τιμή με αριθμό/)).toBeVisible();
  expect(await price("Αλλαγή βρύσης")).toEqual([{ price: 35 }]);
  // A real one, then empty
  await box.fill("42.5"); await save.click();
  await expect.poll(async () => (await price("Αλλαγή βρύσης"))[0].price).toBe(42.5);
  await boss.getByText("Αλλαγή βρύσης").locator("xpath=ancestor::div[.//button][1]").getByRole("button").first().click();
  await box.fill(""); await save.click();
  await expect.poll(async () => (await price("Αλλαγή βρύσης"))[0].price).toBe(0);
});

test("Λ3 make a business page: the profile leads to it and back", async ({ as, page }) => {
  const me = await pro("pro");
  await page.goto(`/professional/${me.slug}`);
  await expect(page.getByRole("link", { name: /Η επιχείρηση/ })).toHaveCount(0); // none yet
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=business");
  await boss.locator("main input[type=text], main input:not([type])").first().fill("Υδραυλικά Νίκος & Συνεργάτες");
  await boss.getByRole("button", { name: /Αποθήκευση|Δημιουργία/ }).last().click();
  await expect.poll(async () => (await must(root.from("business_pages").select("slug").eq("professional_id", me.id))).length).toBe(1);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/professional/${me.slug}`);
    await expect(page.getByRole("link", { name: /Η επιχείρηση: Υδραυλικά Νίκος/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.getByRole("link", { name: /Η επιχείρηση/ }).click();
  await expect(page).toHaveURL(/\/business\//);
  await expect(page.getByRole("heading", { name: /Υδραυλικά Νίκος/ }).first()).toBeVisible();
  await page.goto(`/en/professional/${me.slug}`);
  await expect(page.getByRole("link", { name: /The business: / })).toHaveAttribute("href", /^\/en\/business\//);
});

test("Λ4 ask for another category: the contact page opens beside the profile", async ({ as }) => {
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=profile");
  await boss.getByRole("button", { name: "Αίτημα αλλαγής κατηγορίας" }).click();
  await expect(boss.locator('main a[href="mailto:support@trustia.gr"]')).toHaveCount(0);
  await expect(boss.getByText("Χρειάζεται τουλάχιστον 1 υπηρεσία και τις ώρες σας")).toBeVisible();
  const link = boss.getByRole("link", { name: "Επικοινωνία" }).and(boss.locator("[target=_blank]"));
  await link.scrollIntoViewIfNeeded();
  const [tab] = await Promise.all([boss.context().waitForEvent("page"), link.click()]);
  await expect(tab).toHaveURL(/\/contact/);
  await boss.goto("/dashboard");
  await expect(boss.getByText("Άνοιξαν το τηλέφωνο")).toBeVisible();
  await boss.setViewportSize({ width: 375, height: 800 });
  expect(await boss.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await boss.getByText("Άνοιξαν το τηλέφωνο").scrollIntoViewIfNeeded();
});

test("Λ5 texts for visitors, both languages", async ({ page }) => {
  for (const [path, yes, no] of [
    ["/how-it-works", "Ο επαγγελματίας επιβεβαιώνει.", /Αυτόματη επιβεβαίωση|πιχειρηματική Σελίδα/i],
    ["/en/how-it-works", "The professional confirms.", /Automatic confirmation|business page/i],
    ["/professionals", "QR και Κάρτες για Εκτύπωση", /Online Shop|οι πελάτες\. Σύντομα/],
    ["/en/professionals", "QR Code and Printed Cards", /Online Shop|find you\. Coming soon/],
  ] as const) {
    await page.goto("about:blank");
  await page.context().clearCookies(); // the site remembers the language of the page before
    await page.goto(path);
    await expect(page.getByText(yes).first()).toBeVisible();
    await expect(page.locator("main, body").first()).not.toContainText(no);
  }
  await page.goto("about:blank");
  await page.context().clearCookies();
  await page.goto("/professionals");
  await page.getByText("QR και Κάρτες για Εκτύπωση").scrollIntoViewIfNeeded();
});

test("Λ6 type both names of a service letter by letter", async ({ as }) => {
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=profile");
  await boss.getByRole("button", { name: "Νέα Υπηρεσία" }).click();
  await boss.getByPlaceholder("π.χ. Men's Haircut").click();
  await boss.keyboard.type("Tap repair", { delay: 40 });
  await expect(boss.getByPlaceholder("π.χ. Men's Haircut")).toHaveValue("Tap repair");
  await boss.getByRole("button", { name: "Ακύρωση" }).first().click();
  await boss.getByText("Επίσκεψη και έλεγχος").locator("xpath=ancestor::div[.//button][1]").getByRole("button").first().click();
  await boss.getByPlaceholder("π.χ. Κούρεμα ανδρικό").click();
  await boss.keyboard.press("End");
  await boss.keyboard.type(" abc", { delay: 40 });
  await expect(boss.getByPlaceholder("π.χ. Κούρεμα ανδρικό")).toHaveValue("Επίσκεψη και έλεγχος abc");
});
