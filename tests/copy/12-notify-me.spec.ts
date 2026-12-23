// "Notify me": a search without results takes an address, the admin sees what is
// missing. Who gets the email, and when: tests/db/professional_alerts.sql
import { createHash } from "node:crypto";
import { test, expect, root, must, dbAs, visitor } from "./lib";

const EMPTY   = "locksmith"; // nobody on the copy has this trade
const ADDRESS = "wants.locksmith@trustia.test";
const clean   = async () => { await root.from("notification_requests").delete().like("email", "wants.%"); };
test.beforeEach(clean);
test.afterAll(clean);

for (const [prefix, button, done, locale] of [["", "Ειδοποίηση", "Θα σας ειδοποιήσουμε μόλις", "el"], ["/en", "Notify me", "We will email you as soon as", "en"]] as const)
  test(`Ε30 the form of an empty search is saved (${locale})`, async ({ page }) => {
    await page.goto(`${prefix}/services?category=${EMPTY}&location=${encodeURIComponent("Πανόραμα")}&lat=40.586&lng=23.031`);
    await page.locator('input[placeholder="email@example.com"]').first().fill(ADDRESS);
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByText(done, { exact: false }).first()).toBeVisible();
    const [row] = await must(root.from("notification_requests").select("*").eq("email", ADDRESS));
    expect(row).toMatchObject({ category_id: EMPTY, location: "Πανόραμα", lat: 40.586, lng: 23.031, locale, notified_at: null });
    expect(row.area_ids).toContain("panorama");
  });

test("Ε31 a search by text alone does not offer it, because there is no trade to wait for", async ({ page }) => {
  await page.goto("/services?q=zzzzqqq");
  await expect(page.locator("main").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Ειδοποίηση" })).toHaveCount(0);
});

test("Α20 the admin sees what is missing, without addresses", async ({ as }) => {
  await must(root.from("notification_requests").insert([
    { email: "wants.one@trustia.test", category_id: EMPTY, location: "Πάτρα, Ελλάδα" },
    { email: "wants.two@trustia.test", category_id: EMPTY, location: "Πάτρα" },
    { email: "wants.demo@example.invalid", category_id: EMPTY, location: "Πάτρα" },
  ]).select("id"));
  const page = await as("admin");
  await page.goto("/admin?tab=categories");
  const row = page.getByRole("listitem").filter({ hasText: "Πάτρα" });
  await expect(row).toContainText("2 περιμένουν");
  await expect(page.locator("body")).not.toContainText("wants.one@");
});

test("Χ30 nobody but the admin reads the addresses, and nobody writes them directly", async () => {
  await must(root.from("notification_requests").insert({ email: "wants.one@trustia.test", category_id: EMPTY, location: "" }).select("id"));
  for (const db of [visitor(), await dbAs("customer"), await dbAs("pro")]) {
    expect((await db.from("notification_requests").select("email")).data ?? []).toEqual([]);
    expect((await db.from("notification_requests").insert({ email: "wants.two@trustia.test", category_id: EMPTY, location: "" })).error).not.toBeNull();
    expect((await db.from("alert_mailboxes").select("*")).data ?? []).toEqual([]);
    // The answer does not say whether somebody already waits
    for (const email of ["wants.one@trustia.test", "wants.three@trustia.test"]) {
      const { data, error, count, status } = await db.rpc("request_alert", { p_email: email, p_category: EMPTY });
      expect({ data, error, count, status }).toEqual({ data: null, error: null, count: null, status: 204 });
    }
  }
});

test("Ε32 the link in the email stops them, but only with the button", async ({ page }) => {
  const kept = async () => (await must(root.from("notification_requests").select("id").eq("email", ADDRESS))).length;
  await must(visitor().rpc("request_alert", { p_email: ADDRESS, p_category: EMPTY }).then((r) => ({ data: true, error: r.error })));
  expect(await kept()).toBe(1);
  // The mailbox gets its token when the first email leaves
  const fingerprint = createHash("sha256").update(ADDRESS).digest("hex");
  await root.from("alert_mailboxes").delete().eq("fingerprint", fingerprint);
  const { stop_token } = await must(root.from("alert_mailboxes").insert({ fingerprint }).select("stop_token").single());

  await page.goto(`/stop/${stop_token}`);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  expect(await kept()).toBe(1);
  await page.getByRole("button", { name: "Σταμάτησέ τα" }).click();
  await expect(page.getByText("Δεν θα σου ξαναγράψουμε.", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Σταμάτησέ τα" })).toHaveCount(0);
  expect(await kept()).toBe(0);
  await visitor().rpc("request_alert", { p_email: ADDRESS, p_category: EMPTY });
  expect(await kept()).toBe(0);
  await root.from("alert_mailboxes").delete().eq("fingerprint", fingerprint);

  // A wrong link looks the same
  await page.goto("/en/stop/nothing");
  await page.getByRole("button", { name: "Stop them" }).click();
  await expect(page.getByText("Done. We will not write to you again.")).toBeVisible();
});
