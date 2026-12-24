// The question about phone notifications: nobody should think that they
// download an app, or that the phone rings like a call.
import { devices, type Locator } from "@playwright/test";
import { searchHelp } from "../../lib/help/search";
import { test, expect, cleanSlate, makeBooking, signIn, watch, PEOPLE } from "./lib";

/** Five pictures, and every one arrives */
async function seePictures(where: Locator) {
  const pictures = where.getByRole("img");
  await expect(pictures).toHaveCount(5);
  for (const picture of await pictures.all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  }
}

const ON = [
  { on: "iPhone",   as: devices["iPhone 13"], says: "βάζεις πρώτα το εικονίδιο του Trustia στην οθόνη Αφετηρίας", en: "you first put the Trustia icon on the Home Screen" },
  { on: "Android",  as: devices["Pixel 7"],   says: "Έρχεται στο κινητό σαν μήνυμα, όχι σαν κλήση", en: "like a message, not a call" },
  { on: "computer", as: devices["Desktop Chrome"], says: "Έρχεται σε αυτόν τον υπολογιστή", en: "It comes to this computer" },
] as const;

for (const { on, as, says, en } of ON)
  test(`Μ10 the question on ${on}: a notification, nothing to download`, async ({ browser, baseURL, problems }) => {
    await cleanSlate();
    await makeBooking("customer", "pro2");
    const { defaultBrowserType: _engine, ...device } = as;
    const context = await browser.newContext({ ...device, baseURL, locale: "el-GR", timezoneId: "Europe/Athens" });
    // A browser without a window has already said no; a person's has not
    await context.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
    const page = await context.newPage();
    watch(page, problems);
    await signIn(page, PEOPLE.pro2.email);
    await page.waitForURL(/dashboard/);

    const box = page.getByLabel("Ειδοποιήσεις στο κινητό");
    await expect(box).toContainText("Να σου έρχεται ειδοποίηση όταν σε ζητάνε;");
    await expect(box).toContainText(says);
    await expect(box).toContainText("Δεν κατεβάζεις τίποτα");
    await expect(box).not.toContainText(/χτυπ/i);
    if (on === "iPhone") {
      await box.getByRole("button", { name: "Δείξε μου πώς" }).click();
      await expect(box.getByRole("listitem")).toHaveCount(5);
      await expect(box).toContainText("Add to Home Screen");
      await expect(box).toContainText("στο αθόρυβο");
      await seePictures(box);
    }
    if (process.env.WORDS_PICTURES) { await box.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.WORDS_PICTURES}/${on}.png` }); }

    await page.goto("/en/dashboard");
    const box2 = page.getByLabel("Phone notifications");
    await expect(box2).toContainText(en);
    await expect(box2).toContainText(/nothing to download/i);
    await expect(box2).not.toContainText(/\bring\b/i);
    if (process.env.WORDS_PICTURES) { await box2.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.WORDS_PICTURES}/${on}-en.png` }); }
    await context.close();
  });

test("Μ11 the guide for iPhone in the help: names of the buttons in both languages, nothing wider than the phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/help/notifications");
  await page.getByRole("link", { name: "Οδηγός για iPhone" }).click();
  await expect(page).toHaveURL(/iphone-icon/);
  // Found by the words people use, in the search of the help
  expect(searchHelp("πως βάζω εικονίδιο στην οθόνη του iphone", "el", 1)[0]?.slug).toBe("iphone-icon");
  expect(searchHelp("add to home screen iphone", "en", 1)[0]?.slug).toBe("iphone-icon");

  for (const [path, title] of [["/help/iphone-icon", "Πώς βάζω το Trustia στην οθόνη του iPhone;"], ["/en/help/iphone-icon", "How do I put Trustia on my iPhone's Home Screen?"]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const steps = page.locator("main article ol");
    for (const name of ["Κοινή χρήση", "Share", "Προσθήκη στην οθόνη Αφετηρίας", "Add to Home Screen", "Άνοιγμα ως εφαρμογής Ιστού", "Open as Web App"])
      await expect(steps).toContainText(name);
    await seePictures(steps);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});
