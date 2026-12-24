// tests/copy/33-quick-profile.spec.ts
// A profile opens faster from the results (components/services/ProfileLink.tsx):
// it loads while the mouse rests on the row, not for every row, and an early
// copy never counts as a visit and never shows an old heart.
import type { Page, Request } from "@playwright/test";
import { PEOPLE, cleanSlate, customerId, expect, must, pro, root, signIn, test } from "./lib";

test.beforeEach(cleanSlate);
const RESULTS = "/services?category=electrician";
const row = (page: Page) => page.locator(".plate-name a", { hasText: "Ελένη" });
const views = async () => (await must(root.from("professionals").select("profile_views").eq("id", (await pro("pro2")).id).single())).profile_views as number;

/** "requestfinished" and not response.finished(): on a slow machine the second sometimes never answered */
const isWholeProfile = (r: Request) => /\/professional\/.*_rsc=/.test(r.url()) && !r.headers()["next-router-prefetch"];

/** Whole profiles asked for by the list. The small map of a page, which Next.js loads by itself, has a "prefetch" header */
function profilesAsked(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/professional\/.*_rsc=/.test(r.url()) && !r.headers()["next-router-prefetch"]) asked.push(r.url());
  });
  return asked;
}

test("Γ1 the mouse on a row loads that profile once, no row loads by itself, and only opening it is a visit", async ({ page }) => {
  const before = await views();
  const asked = profilesAsked(page);
  await page.goto(RESULTS);
  await expect(row(page)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(asked, "nothing before the mouse").toHaveLength(0);

  const early = page.waitForEvent("requestfinished", isWholeProfile);
  await row(page).hover();
  await early;
  await page.waitForTimeout(1500); // long enough for a wrong count to arrive
  expect(await views(), "loaded early, not visited").toBe(before);

  await row(page).click();
  await expect(page.getByRole("heading", { level: 1, name: /Ελένη/ })).toBeVisible();
  await expect.poll(views).toBe(before + 1);
  expect(asked, "the early copy is used").toHaveLength(1);
});

test("Γ2 with a slow answer the outline shows at once, and goes when the profile is there", async ({ page }) => {
  await page.route(/\/professional\/.*_rsc=/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto(RESULTS);
  await row(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Ανοίγει το προφίλ" })).toBeVisible({ timeout: 700 });
  await expect(page.getByRole("heading", { level: 1, name: /Ελένη/ })).toBeVisible();
  await expect(page.locator(".opening")).toHaveCount(0);
});

test("Γ3 a heart pressed on the profile is still there when it is opened again right away", async ({ as }) => {
  const page = await as("customer");
  const mine = { customer_id: await customerId("customer"), professional_id: (await pro("pro2")).id };
  await root.from("favorites").delete().match(mine);
  await page.goto(RESULTS);
  // Opened from the early copy: that one is kept, and still has the empty heart
  const early = page.waitForEvent("requestfinished", isWholeProfile);
  await row(page).hover();
  await early;
  await row(page).click();
  await page.getByRole("button", { name: "Αποθήκευση" }).click();
  await expect.poll(async () => (await must(root.from("favorites").select("id").match(mine))).length).toBe(1);
  await page.waitForTimeout(500);
  await page.goBack();
  await row(page).click();
  await expect(page.getByRole("heading", { level: 1, name: /Ελένη/ })).toBeVisible();
  await expect(page.locator(".profile-tools button").first()).toHaveAttribute("aria-label", /Αφαίρεση|Αποθηκευμ/);
  await root.from("favorites").delete().match(mine);
});

test("Γ4 a finger that scrolls over the rows loads nothing, a finger that rests does", async ({ browser }) => {
  const context = await browser.newContext({ locale: "el-GR", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const asked = profilesAsked(page);
  await page.goto(RESULTS);
  const box = (await row(page).boundingBox())!;
  const finger = await context.newCDPSession(page);
  const at = (type: string, y = 0) => finger.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x: box.x + 20, y: box.y + 10 - y }] });
  await at("touchStart"); await at("touchMove", 40); await at("touchMove", 90); await at("touchEnd");
  await page.waitForTimeout(600);
  expect(asked).toHaveLength(0);
  await page.evaluate(() => scrollTo(0, 0));
  // The list may still be rolling from the finger, and on a slow computer the row wakes up late:
  // lay the finger down again until the row answers. One profile is asked for, never two
  await expect(async () => {
    expect(Math.round((await row(page).boundingBox())!.y)).toBe(Math.round(box.y));
    await at("touchStart");
    await page.waitForTimeout(300);
    await at("touchEnd");
    expect(asked.length).toBe(1);
  }).toPass();
  await context.close();
});

test("Γ5 a profile opened as a visitor knows the customer after signing in", async ({ page }) => {
  await page.goto(RESULTS);
  await row(page).click();
  await expect(page.locator(".profile-tools a").first(), "for a visitor the heart leads to the sign-in").toBeVisible();
  await page.goBack();
  await signIn(page, PEOPLE.customer.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto(RESULTS);
  await row(page).click();
  await expect(page.locator(".profile-tools").getByRole("button", { name: /Αποθήκευση|Αφαίρεση/ })).toBeVisible();
});
