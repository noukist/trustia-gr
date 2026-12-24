// The question about phone notifications: nobody should think that they
// download an app, or that the phone rings like a call.
import { devices } from "@playwright/test";
import { test, expect, cleanSlate, makeBooking, signIn, watch, PEOPLE } from "./lib";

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
      await expect(box.getByRole("listitem")).toHaveCount(3);
      await expect(box).toContainText("πάτα «Προσθήκη»");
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
