// Personal deals, the kept price and late renewals (docs/member-prices.md).
// Every single rule is checked in tests/db/member_prices.sql; here is what people see and press.
import { execFileSync } from "node:child_process";
import { test, expect, pro, root, must, cleanSlate, dbAs, visitor, PEOPLE } from "./lib";
import { ignoresSwitch, notificationEmail } from "../../supabase/functions/send-notification-emails/template";

/** Straight into the copy's own database: the deals are in a schema that the API does not publish */
const sql = (text: string) => execFileSync("docker",
  ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"],
  { input: text, stdio: ["pipe", "ignore", "inherit"] });

/** Everybody back to the free start, without deals */
async function fresh() {
  await cleanSlate();
  sql(`DELETE FROM private.member_deals; DELETE FROM private.member_terms; DELETE FROM private.member_steps;
    DELETE FROM subscriptions WHERE id NOT IN (SELECT DISTINCT ON (professional_id) id FROM subscriptions ORDER BY professional_id, created_at);
    UPDATE subscriptions SET payment_status = 'pending', billing_plan = 'annual', starts_at = now(), ends_at = now() + interval '180 days', payment_verified_at = null
    WHERE professional_id IN (SELECT id FROM professionals WHERE user_id IS NOT NULL);
    SELECT private.reprice(id) FROM professionals WHERE user_id IS NOT NULL;`);
}
test.beforeEach(fresh);
test.afterAll(fresh);

/** Paid once, and the year ended so many days ago */
async function lateBy(days: number) {
  const eleni = await pro("pro2");
  sql(`UPDATE subscriptions SET payment_status = 'verified' WHERE professional_id = '${eleni.id}';
    UPDATE subscriptions SET starts_at = now() - interval '1 year ${days} days', ends_at = now() - interval '${days} days' WHERE professional_id = '${eleni.id}';
    SELECT private.pause_if_late('${eleni.id}'), private.reprice('${eleni.id}');`);
  return eleni;
}

test("Τ1 the admin finds somebody and gives a free place; they see the thanks and not the reason", async ({ as }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=deals");
  await admin.getByLabel("Βρες επαγγελματία").fill("ηλεκτρολογου");   // no accents, no capitals
  await admin.getByRole("button", { name: "Βρες" }).click();
  await admin.getByRole("link", { name: /Ελένη Ηλεκτρολόγου/ }).click();
  await admin.getByRole("button", { name: "Δώσε τη συμφωνία" }).click();
  await expect(admin.getByRole("main").getByRole("alert")).toHaveText("Διάλεξε ή γράψε ένα γιατί.");
  await admin.getByRole("button", { name: "Μας έφερε κόσμο" }).click();
  await admin.getByRole("button", { name: "3 χρόνια" }).click();
  await admin.getByRole("button", { name: "Δώσε τη συμφωνία" }).click();
  await expect(admin.getByRole("heading", { name: /Έχει: Δωρεάν, έως/ })).toBeVisible();

  const eleni = await as("pro2");
  await eleni.goto("/dashboard?tab=subscription");
  await expect(eleni.getByRole("heading", { name: "Ευχαριστούμε. Αυτό είναι δικό σου." })).toBeVisible();
  await expect(eleni.getByText(/είναι δωρεάν έως/)).toBeVisible();
  await expect(eleni.getByText("Το πλάνο που θα πληρώσεις")).toHaveCount(0);
  expect(await eleni.content()).not.toContain("Μας έφερε κόσμο");

  // The list of the admin does not ask to confirm a payment that nobody owes
  await admin.goto("/admin?tab=professionals");
  await expect(admin.getByRole("button", { name: "Επιβεβαίωση πληρωμής: Ελένη Ηλεκτρολόγου" })).toHaveCount(0);
  await admin.goto("/admin?tab=history&area=deal");
  await expect(admin.getByText("Γιατί: Μας έφερε κόσμο").first()).toBeVisible();
});

test("Τ2 a discount is in the price that the member chooses and owes", async ({ as }) => {
  const eleni = await pro("pro2");
  const admin = await as("admin");
  await admin.goto(`/admin?tab=deals&pro=${eleni.id}`);
  await admin.getByRole("button", { name: "Έκπτωση" }).click();
  await admin.getByRole("button", { name: "Χωρίς τέλος" }).click();
  await admin.getByRole("button", { name: "Γνωριμία" }).click();
  await admin.getByRole("button", { name: "Δώσε τη συμφωνία" }).click();
  await expect(admin.getByRole("heading", { name: "Έχει: Έκπτωση 25%, χωρίς τέλος" })).toBeVisible();

  const page = await as("pro2");
  await page.goto("/dashboard?tab=subscription");
  await expect(page.getByText(/έκπτωση 25% στη συνδρομή σου, όσο υπάρχει το Trustia και ανανεώνεις/)).toBeVisible();
  await page.getByRole("radio", { name: /6 Μήνες/ }).check();
  await page.getByRole("button", { name: "Επιλογή αυτού του πλάνου" }).click();
  await expect.poll(async () => Number((await must(root.from("subscriptions").select("total_amount").eq("professional_id", eleni.id).single())).total_amount)).toBe(37.5);
});

test("Τ3 missed it by ten days: asks with one press, the admin keeps the price, both hear about it", async ({ as }) => {
  const eleni = await lateBy(10);
  expect(await must(visitor().rpc("expired_professional_ids"))).toContain(eleni.id);
  const page = await as("pro2");
  await page.goto("/dashboard?tab=subscription");
  await page.getByRole("button", { name: "Θέλω να κρατήσω την τιμή μου" }).click();
  await expect(page.getByText(/Το λάβαμε/)).toBeVisible();

  const admin = await as("admin");
  await admin.goto("/admin?tab=deals");
  await admin.getByRole("link", { name: /Ελένη Ηλεκτρολόγου.*10 μέρες καθυστέρηση, ζήτησε/ }).click();
  await admin.getByRole("button", { name: "Το ξέχασε" }).click();
  await admin.getByRole("button", { name: "Κράτα την τιμή" }).click();
  await expect(admin.getByRole("heading", { name: "Κρατάει την τιμή του προφίλ" })).toBeVisible();

  expect(await must(visitor().rpc("expired_professional_ids"))).not.toContain(eleni.id);
  const told = await must(root.from("notifications").select("kind").eq("user_id", eleni.user_id));
  expect(told.map((n: { kind: string }) => n.kind).sort()).toEqual(["price_kept", "price_paused"]);

  // A wrong press can be taken back
  await admin.getByRole("button", { name: "Αναίρεση" }).click();
  await expect(admin.getByRole("heading", { name: "Η παλιά τιμή δεν κρατήθηκε" })).toBeVisible();
});

test("Τ4 a helper forgives a small delay, not a big one, and gives nothing away", async ({ as }) => {
  const admin = await dbAs("admin"), helper = await dbAs("customer2");
  const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: `Βοηθοί ${Date.now()}`, p_description: "", p_grants: [{ permission: "deals.forgive", scopeType: "all", scopeId: "" }] })) as string;
  try {
    await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }));
    const eleni = await lateBy(40);
    const page = await as("customer2");
    await page.goto(`/admin?tab=deals&pro=${eleni.id}`);
    await expect(page.getByText(/Η καθυστέρηση είναι πάνω από 30 μέρες/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Κράτα την τιμή" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Δώσε συμφωνία" })).toHaveCount(0);
    expect((await helper.rpc("staff_decide_late", { p_professional_id: eleni.id, p_keep: true, p_reason: "test" })).error?.message).toBe("too_late_for_helper");
    expect((await helper.rpc("staff_give_deal", { p_professional_id: eleni.id, p_percent: null, p_months: null, p_reason: "test", p_seen: null })).error?.message).toBe("not_allowed");
    await fresh();
    await lateBy(20);
    await page.reload();
    await page.getByRole("button", { name: "Το ξέχασε" }).click();
    await page.getByRole("button", { name: "Κράτα την τιμή" }).click();
    await expect(page.getByRole("heading", { name: "Κρατάει την τιμή του προφίλ" })).toBeVisible();
  } finally {
    await admin.rpc("remove_staff_member", { p_user_id: helper.uid, p_role_id: group });
    await admin.rpc("delete_staff_group", { p_id: group });
  }
});

test("Τ5 nobody reaches it from outside", async () => {
  const eleni = await dbAs("pro2"), id = (await pro("pro2")).id;
  for (const c of [eleni, visitor()]) {
    for (const [name, args] of [
      ["staff_give_deal", { p_professional_id: id, p_percent: null, p_months: null, p_reason: "εγώ", p_seen: null }],
      ["staff_stop_deal", { p_professional_id: id, p_reason: "εγώ", p_seen: id }],
      ["staff_decide_late", { p_professional_id: id, p_keep: true, p_reason: "εγώ" }],
      ["staff_member", { p_professional_id: id }], ["staff_deals", {}], ["staff_find_member", { p_text: "ελένη" }],
    ] as const) expect((await c.rpc(name, args)).error?.code, name).toBe("42501");
    // The tables are not part of the API at all
    for (const table of ["member_deals", "member_terms"]) {
      expect((await c.from(table).select("*")).error, table).not.toBeNull();
      expect((await c.schema("private").from(table).select("*")).error, table).not.toBeNull();
    }
    for (const change of [{ total_amount: 1 }, { payment_status: "verified" }, { ends_at: "2099-01-01" }])
      await c.from("subscriptions").update(change).eq("professional_id", id);
    await c.from("platform_settings").update({ value: 9999 }).eq("key", "helper_forgive_days");
  }
  const sub = await must(root.from("subscriptions").select("total_amount, payment_status, ends_at").eq("professional_id", id).single());
  expect([Number(sub.total_amount), sub.payment_status, sub.ends_at < "2099"]).toEqual([84, "pending", true]);
  expect((await must(root.from("platform_settings").select("value").eq("key", "helper_forgive_days").single())).value).not.toBe(9999);
});

test("Τ6 a deal does not move anybody in the search", async ({ page }) => {
  const names = async () => { await page.goto("/services?category=electrician"); return page.locator('a[href*="/professional/"]').evaluateAll((l) => l.map((a) => a.getAttribute("href"))); };
  const before = await names();
  expect(before.length).toBeGreaterThan(0);
  const eleni = await pro("pro2"), admin = await dbAs("admin");
  await must(admin.rpc("staff_give_deal", { p_professional_id: eleni.id, p_percent: null, p_months: null, p_reason: "test", p_seen: null }).select());
  expect(await names()).toEqual(before);
});

test("Τ7 it fits on a phone", async ({ as }) => {
  const eleni = await lateBy(10);
  const page = await as("admin");
  await page.setViewportSize({ width: 360, height: 740 });
  for (const url of ["/admin?tab=deals", `/admin?tab=deals&pro=${eleni.id}`]) {
    await page.goto(url);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(360);
  }
});

// Migration 163 puts the sum of the price groups inside the price of 125. Running 125 again without 163 loses it without an error
test("Τ8 a discount comes off the sum of two price groups, and a free place covers both", async () => {
  const anna = await pro("pro3"), db = await dbAs("pro3"), admin = await dbAs("admin");
  const owes = async () => Number((await must(root.from("subscriptions").select("total_amount").eq("professional_id", anna.id).single())).total_amount);
  const give = (percent: number | null, seen: string | null) =>
    must(admin.rpc("staff_give_deal", { p_professional_id: anna.id, p_percent: percent, p_months: null, p_reason: "test", p_seen: seen }).then((r) => ({ data: true, error: r.error })));
  const trades = (extra: string[]) => must(db.rpc("set_my_trades", { p_extra: extra }).then((r) => ({ data: true, error: r.error })));
  try {
    await trades(["plumber"]);
    expect(await owes()).toBe(117);
    await give(25, null);
    expect(await owes()).toBe(87.75);
    const card = await must(admin.rpc("staff_member", { p_professional_id: anna.id })) as unknown as { price: { list: number; own: number }; deal: { id: string } };
    expect(card.price).toEqual({ list: 117, own: 87.75 });
    await give(null, card.deal.id);
    expect(await owes()).toBe(0);
  } finally {
    await trades([]);
  }
});

test("Τ9 emails about their subscription leave with the switch off, everything else keeps to it", async ({ as }) => {
  // Every kind that the database writes to a member, straight from its functions
  const written = execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-qAt"], { encoding: "utf8", input:
    String.raw`SELECT DISTINCT m[1] FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
      regexp_matches(p.prosrc, $r$tell_member\([^,]+,\s*'([a-z_]+)'$r$, 'g') m WHERE n.nspname IN ('public', 'private')` }).trim().split("\n").sort();
  expect(written).toEqual(["deal_given", "deal_stopped", "period_ended", "period_ends", "price_kept", "price_let_go", "price_paused"]);

  const mail = (kind: string, en: boolean) => notificationEmail({ title: "Τ", body: "Κ", link: "/dashboard?tab=subscription", kind }, en, { site: "https://example.test", demo: true });
  for (const kind of written) {
    expect(ignoresSwitch(kind), kind).toBe(true);
    // The email gives the true reason, and no link to a switch that would not stop it
    for (const en of [false, true]) for (const words of [mail(kind, en).text, mail(kind, en).html]) {
      expect(words).toContain(en ? "about your Trustia subscription" : "αφορά τη συνδρομή σου");
      expect(words).not.toContain("booking-emails");
    }
  }
  for (const kind of ["requested", "declined", "new_review", "service_reminder", "phone_review", "deal_decision", "welcome_professional", "toString", "", null])
    expect(ignoresSwitch(kind), String(kind)).toBe(false);
  expect(mail("new_review", false).text).toContain("booking-emails");

  // The professional reads it beside the switch
  const page = await as("pro");
  await page.goto("/dashboard?tab=bookings");
  await expect(page.locator("#booking-emails-why")).toContainText("Τα email για τη λήξη και την τιμή της συνδρομής σου έρχονται πάντα.");
});
