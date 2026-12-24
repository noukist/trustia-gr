// =============================================================
// tests/copy/27-list-order.spec.ts: one fair order for every list
// =============================================================
// Migration 152. The numbers themselves are checked in
// tests/db/list_score.sql; here the pages that use them.
// =============================================================

import { test, expect, root, must, cleanSlate, dbAs, pro } from "./lib";
import type { Page } from "@playwright/test";

const NAME = "Σειρούλας";
const clear = async () => {
  await root.from("professionals").delete().eq("last_name", NAME);
  await must(root.from("link_customers").delete().neq("professional_id", crypto.randomUUID()).select("user_id"));
};
test.beforeEach(async () => { await cleanSlate(); await clear(); });
test.afterAll(clear);

test("Χ77 many poor reviews do not come before fewer good ones, in the search and in the area", async ({ page }) => {
  const person = (first_name: string, rating: number, review_count: number, list_score: number) => ({
    first_name, last_name: NAME, rating, review_count, list_score, phone: "2100000097", email: `order-${crypto.randomUUID()}@trustia.test`,
    category_id: "pools", tier: "specialists", status: "active", profile_complete: true, city: "Καβάλα", lat: 40.94, lng: 24.41, created_at: "2020-01-01T00:00:00Z",
  });
  await must(root.from("professionals").insert([person("Πολλές", 3.1, 60, 3.17), person("Καλές", 4.9, 40, 4.8), person("Δύο", 5, 2, 4.29)]).select("id"));
  const names = async (on: Page, path: string) => {
    await on.goto(path);
    const cards = on.locator(".plate-name a", { hasText: NAME });
    await expect(cards).toHaveCount(3);
    return (await cards.allInnerTexts()).map((n) => n.split(" ")[0]);
  };
  for (const path of [`/services?category=pools&location=${encodeURIComponent("Καβάλα")}&lat=40.94&lng=24.41`, "/pools/kavala"])
    expect(await names(page, path), path).toEqual(["Καλές", "Δύο", "Πολλές"]);
});

test("Ε53 from the professional's QR, through sign-in, a customer counts once", async ({ browser, as }) => {
  const boss = await as("pro2");
  await boss.goto("/dashboard");
  const place = boss.getByRole("region", { name: "Η θέση σου στη λίστα" });
  await expect(place.getByText("Απάντα γρήγορα. Ζήτα κριτική. Ανέβα στη λίστα.")).toBeVisible();
  await expect(place.getByRole("img", { name: "Έγινε" }).or(place.getByRole("img", { name: "Όχι ακόμα" }))).toHaveCount(4);

  const { id, slug } = await pro("pro2");
  const came = async () => (await must(root.from("link_customers").select("user_id").eq("professional_id", id))).map((r: { user_id: string }) => r.user_id);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/professional/${slug}?from=me`);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  const link = page.getByRole("dialog").locator("a[href*=\"/login?next=\"]");
  await expect(link).toHaveAttribute("href", new RegExp(encodeURIComponent("?from=me")));
  expect(await came()).toEqual([]);
  await context.close();


  const customer = await as("customer");
  await customer.goto(`/professional/${slug}?from=me`);
  await expect.poll(came).toEqual([(await dbAs("customer")).uid]);
  await customer.reload();
  await customer.waitForLoadState("networkidle");
  expect(await came()).toHaveLength(1);
  // The professional opening their own link does not count, nor does a visit without the mark
  await boss.goto(`/professional/${slug}?from=me`);
  await boss.waitForLoadState("networkidle");
  const other = await as("customer2");
  await other.goto(`/professional/${slug}`);
  await other.waitForLoadState("networkidle");
  expect(await came()).toHaveLength(1);
});

test("Χ78 the count of the link is closed to everybody else", async () => {
  const db = await dbAs("customer"), id = (await pro("pro2")).id;
  expect((await db.from("link_customers").select("user_id")).data ?? []).toEqual([]);
  expect((await db.from("link_customers").insert({ professional_id: id, user_id: db.uid })).error).not.toBeNull();
  const boss = await dbAs("pro2");
  await boss.from("professionals").update({ list_score: 9 }).eq("id", id);
  expect((await must(root.from("professionals").select("list_score").eq("id", id).single()) as { list_score: number }).list_score).toBeLessThan(5);
});
