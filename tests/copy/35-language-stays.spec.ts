// =============================================================
// tests/copy/35-language-stays.spec.ts: the chosen language stays
// =============================================================
// Reported by the owner on 24 December 2026: from English to Greek, then
// the profile, and it is English again. No other story could see it,
// because their browser asks for Greek. Here it asks for English.
// Since then: Greek for everybody, English for whoever presses it.
//   Γ30  English browser, to English and back to Greek: the whole menu is Greek
//   Γ31  the other way round, with a Greek browser
//   Γ32  signing out, a reload and a typed address keep the language too
//   Γ33  Greek for a new visitor with an English browser, also with the old cookie
//   Γ34  on /en/services one press on EL is enough, and EN is remembered
// =============================================================
import { test, expect, root, PASSWORD, PEOPLE, signIn, type Person } from "./lib";
import type { Page } from "@playwright/test";

type Lang = "el" | "en";
const inLanguage = async (page: Page, lang: Lang, where: string) => {
  await expect(page.locator("html"), where).toHaveAttribute("lang", lang);
  await expect.poll(() => /^\/en(\/|$)/.test(new URL(page.url()).pathname), { message: `${where}: ${page.url()}` }).toBe(lang === "en");
  await expect(page.locator("header a[href]").first(), where).toHaveAttribute("href", lang === "en" ? "/en" : "/");
};
/** The menu of the account on a computer, the drawer on a phone */
const openMenu = async (page: Page, phone: boolean) => {
  if (phone) await page.getByRole("button", { name: /Άνοιγμα μενού|Open menu/ }).click();
  else await page.locator("header button[aria-haspopup]:visible").last().click();
};
/** The link where a finger can reach it: a closed drawer still holds its links, outside the screen */
const reach = async (page: Page, href: string, phone: boolean) => {
  const seen = () => page.locator(`a[href="${href}"]`).evaluateAll((list) => list.findIndex((a) => {
    const b = a.getBoundingClientRect(), at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return b.width > 0 && !!at && a.contains(at);
  }));
  await page.waitForTimeout(500); // the menu of the page before is still closing
  if ((await seen()) < 0) { await page.evaluate(() => scrollTo(0, 0)); await openMenu(page, phone); await page.waitForTimeout(500); }
  return page.locator(`a[href="${href}"]`).nth(await seen());
};
const change = (page: Page, to: Lang) => page.locator("button:visible", { hasText: new RegExp(`^${to}$`, "i") }).first().click();

for (const [who, phone] of [["customer", false], ["customer", true], ["pro", false], ["pro", true]] as [Person, boolean][])
  for (const [browserAsks, to] of [["en-US", "el"], ["el-GR", "en"]] as [string, Lang][])
    test(`${to === "el" ? "Γ30" : "Γ31"} ${who}, ${phone ? "phone" : "computer"}, browser in ${browserAsks}: change to ${to} and press the whole menu`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, locale: browserAsks, timezoneId: "Europe/Athens", viewport: phone ? { width: 390, height: 800 } : { width: 1300, height: 850 } });
      const page = await context.newPage();
      await signIn(page, PEOPLE[who].email);
      await page.waitForURL((u) => !u.pathname.includes("/login"));
      await inLanguage(page, "el", "before the change"); // whatever the browser speaks
      if (to === "el") {
        if (phone) await openMenu(page, true);
        await change(page, "en");
        await inLanguage(page, "en", "after the first change");
      }
      await page.waitForLoadState("networkidle"); // the pages behind the links arrive in advance, as for a person who reads a little
      if (phone) await openMenu(page, true);
      await change(page, to);
      await inLanguage(page, to, "after the change");
      await page.waitForLoadState("networkidle");

      const links = () => page.locator("header a:visible, [role=dialog] a:visible, [role=menu] a:visible");
      await page.waitForTimeout(500);
      await openMenu(page, phone);
      const all = await links().evaluateAll((list) => [...new Set(list.map((a) => a.getAttribute("href")!))].filter((h) => h.startsWith("/") && !h.includes("#")));
      expect(all.length).toBeGreaterThan(4);
      for (const href of all) {
        await (await reach(page, href, phone)).click();
        await page.waitForURL((u) => u.pathname + u.search === href || u.pathname === href.split("?")[0]);
        await inLanguage(page, to, `pressed ${href}`);
      }
      await context.close();
    });

test("Γ32 a reload, a typed address and signing out keep the language", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: "en-US" });
  const page = await context.newPage();
  // Somebody of its own: signing out ends every session, also those the other stories keep
  const email = `language.${Date.now()}@trustia.test`;
  expect((await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.waitForLoadState("networkidle");
  await change(page, "en");
  await inLanguage(page, "en", "after the first change");
  await page.waitForLoadState("networkidle");
  await change(page, "el");
  await inLanguage(page, "el", "after the change");
  await page.reload();
  await inLanguage(page, "el", "reload");
  await page.goto("/profile");
  await inLanguage(page, "el", "typed /profile");
  await page.locator("header button[aria-haspopup]:visible").last().click();
  await page.getByRole("menuitem", { name: /Αποσύνδεση/ }).or(page.getByRole("button", { name: /Αποσύνδεση/ })).first().click();
  await page.waitForURL((u) => u.pathname === "/"); // the site goes to the home page by itself
  await expect(page.getByRole("link", { name: "Σύνδεση" }).first()).toBeVisible();
  await inLanguage(page, "el", "signed out");
  await page.goto("/profile"); // sends to sign-in
  await inLanguage(page, "el", "sign-in");
  await context.close();
});

test("Γ33 Greek is the first language for everybody, also with an English browser and the old cookie", async ({ browser, baseURL }) => {
  for (const old of [false, true]) {
    const context = await browser.newContext({ baseURL, locale: "en-US" });
    // The site of before wrote this by itself, so it says nothing about what the person wants
    if (old) await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
    const page = await context.newPage();
    for (const path of ["/", "/services", "/services?category=plumber", "/login", "/register/professional", "/my-bookings"]) {
      await page.goto(path);
      await inLanguage(page, "el", `${path}, old cookie: ${old}`);
    }
    await context.close();
  }
});

for (const phone of [false, true])
  test(`Γ34 /en/services: one press on EL, and it stays; EN is remembered as well (${phone ? "phone" : "computer"})`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, locale: "en-US", viewport: phone ? { width: 390, height: 800 } : { width: 1300, height: 850 } });
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
    const page = await context.newPage();
    const press = async (to: Lang) => { if (phone) await openMenu(page, true); await change(page, to); };
    await page.goto("/en/services?category=plumber");
    await inLanguage(page, "en", "an English address is English");
    await page.waitForLoadState("networkidle");
    await press("el");
    await inLanguage(page, "el", "one press");
    expect(new URL(page.url()).search, "the search is kept").toBe("?category=plumber");
    await page.goto("/services");
    await inLanguage(page, "el", "typed");

    await press("en");
    await inLanguage(page, "en", "pressed EN");
    for (const path of ["/", "/services?category=plumber"]) {
      await page.goto(path);
      await inLanguage(page, "en", `typed ${path} after EN`);
    }
    await press("el");
    await inLanguage(page, "el", "back to Greek");
    await page.goto("/");
    await inLanguage(page, "el", "typed / after EL");
    await context.close();
  });
