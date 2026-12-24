// On a slow phone people type before the page's code has loaded.
// What they typed, or what the phone filled in, must still count.
import type { Page } from "@playwright/test";
import { test, expect, root, must, pro, PEOPLE, PASSWORD } from "./lib";

const slow = (page: Page) => page.route(/_next\/static\/.*\.js/, async (r) => { await new Promise((s) => setTimeout(s, 2000)); await r.continue(); });
/** The code of the page has arrived and runs */
const ready = async (page: Page) => { await page.waitForLoadState("load"); await page.waitForTimeout(1500); };

test("Κ30 sign in with details typed before the page was ready", async ({ page }) => {
  await slow(page);
  await page.goto("/login", { waitUntil: "commit" });
  await page.locator("input[type=email]").click();
  await page.keyboard.type(PEOPLE.customer.email);
  await page.locator("input[type=password]").click();
  await page.keyboard.type(PASSWORD);
  await ready(page);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
});

test("Κ31 an early message stays when the next field is filled in", async ({ page }) => {
  await slow(page);
  await page.goto("/contact", { waitUntil: "commit" });
  const message = page.locator("form textarea").first();
  await message.click();
  await page.keyboard.type("Γραμμένο νωρίς");
  await ready(page);
  await page.locator("form input[type=email]").first().fill("someone@example.com");
  await expect(message).toHaveValue("Γραμμένο νωρίς");
});

test("Κ32 the new account form remembers early text and the accepted terms", async ({ page }) => {
  await slow(page);
  await page.goto("/register", { waitUntil: "commit" });
  const terms = page.locator("form input[type=checkbox]").first();
  await page.locator("form input[type=email]").click();
  await page.keyboard.type("early@example.com");
  await terms.check();
  await ready(page);
  await page.locator("form input[type=password]").first().fill("Trustia-2026!early"); // draws the form again
  await expect(page.locator("form input[type=email]")).toHaveValue("early@example.com");
  await expect(terms).toBeChecked();
});

test("Κ33 the profile opens for typing only when it can keep the text", async ({ as }) => {
  const page = await as("pro2");
  const id = (await pro("pro2")).id;
  await slow(page);
  await page.goto("/dashboard?tab=profile", { waitUntil: "commit" });
  const about = page.locator("form textarea").first();
  await expect(about).toBeDisabled();
  await about.fill("Καινούριο κείμενο από αργό κινητό"); // waits until it opens
  await page.locator("form button[type=submit]").first().click();
  await expect.poll(async () => (await must(root.from("professionals").select("bio").eq("id", id).single())).bio).toBe("Καινούριο κείμενο από αργό κινητό");
});

test("Κ34 the bell arrives late: the page does not wait for it", async ({ as }) => {
  const page = await as("pro2");
  const id = (await pro("pro2")).id;
  // Slow is only the file with the bell in it, found by what it asks the database
  let held = false;
  await page.route(/_next\/static\/.*\.js/, async (r) => {
    const file = await r.fetch();
    if ((await file.text()).includes("id, title, body, link, read, created_at")) { held = true; await new Promise((s) => setTimeout(s, 7000)); }
    await r.fulfill({ response: file }).catch(() => {}); // the page may be closed by then
  });
  await page.goto("/dashboard?tab=profile", { waitUntil: "commit" });
  await expect.poll(() => held).toBe(true); // from here on the page runs without its bell
  await page.waitForTimeout(500);
  const text = `Γραμμένο πριν έρθει το καμπανάκι ${Date.now()}`;
  await page.locator("form textarea").first().fill(text);
  await page.locator("form button[type=submit]").first().click();
  await expect.poll(async () => (await must(root.from("professionals").select("bio").eq("id", id).single())).bio, { timeout: 3000 }).toBe(text);
  await expect(page.getByText("Το προφίλ ενημερώθηκε!")).toBeVisible({ timeout: 1000 });
});

// The keyboard is in the box before the page's code has arrived
test("Κ35 the keyboard keeps its place even when it was there before the page was ready", async ({ page }) => {
  await must(root.from("missing_services").delete().neq("key", "").select("key"));
  let go = () => {}; const held = new Promise<void>((r) => { go = r; });
  await page.route(/_next\/static\/.*\.js/, async (r) => { await held; await r.continue(); });
  await page.goto(`/services?missing=${encodeURIComponent("επισκευή ποδηλάτων")}`, { waitUntil: "commit" });
  const box = page.locator("#missing"), send = box.getByRole("button", { name: "Στείλε" });
  await send.focus(); go();
  await page.waitForLoadState("networkidle");
  await expect(send).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box.getByRole("status")).toBeVisible();
  await expect(box).toBeFocused({ timeout: 3000 });
});
