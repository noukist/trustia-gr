// Admin stories
import { test, expect, pro, root, must, cleanSlate, dbAs } from "./lib";

test.beforeEach(cleanSlate);

for (const tab of ["overview", "professionals", "categories", "reports", "announcements", "appearance", "settings"])
  test(`Α1 admin tab opens: ${tab}`, async ({ as }) => {
    const page = await as("admin");
    expect((await page.goto(`/admin?tab=${tab}`))!.status()).toBe(200);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "pixels wider than the phone").toBeLessThanOrEqual(0);
  });

test("Α2 a customer's report arrives in the admin", async ({ as }) => {
  const c = await dbAs("customer");
  await must(c.from("reports").insert({ reporter_id: c.uid, target_type: "professional", target_id: (await pro("pro2")).id, reason: "spam", details: "Αναφορά για δοκιμή" }).select("id"));
  const page = await as("admin");
  await page.goto("/admin?tab=reports");
  await expect(page.getByText("Αναφορά για δοκιμή")).toBeVisible();
});

test("Α3 a suspended professional disappears from the site, and comes back", async ({ page }) => {
  const p = await pro("pro2");
  const admin = await dbAs("admin");
  try {
    await must(admin.from("professionals").update({ status: "inactive" }).eq("id", p.id).select("id"));
    expect((await page.goto(`/professional/${p.slug}`))!.status()).toBe(404);
  } finally {
    await must(root.from("professionals").update({ status: "active" }).eq("id", p.id).select("id"));
  }
  expect((await page.goto(`/professional/${p.slug}`))!.status()).toBe(200);
});
