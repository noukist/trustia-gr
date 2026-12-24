// A subscription is for 6 or 12 months (Stathi, 24 December 2026; migration 172).
// The plan of 3 months ("monthly" in the database) is no longer offered, but
// whoever has it keeps their price and their months.
import { execFileSync } from "node:child_process";
import { test, expect, pro, root, must, cleanSlate, dbAs, signIn, visitor, PASSWORD } from "./lib";

/** One value straight from the copy's own database: these functions are in a schema that the API does not publish */
const sql = (text: string) => execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], { input: text }).toString().trim();
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
/** The subscription of Eleni, electrician; `change` prepares it */
async function elenis(change?: object) {
  const { id } = await pro("pro2");
  if (change) await must(root.from("subscriptions").update(change).eq("professional_id", id).select("id"));
  const rows = await must(root.from("subscriptions").select("billing_plan, total_amount, payment_status, starts_at, ends_at")
    .eq("professional_id", id).order("created_at", { ascending: false }));
  return { rows, ...rows[0], total_amount: Number(rows[0].total_amount) };
}
/** Everybody as the copy starts: the free months, 12 months chosen */
async function fresh() {
  await cleanSlate();
  const { id } = await pro("pro2");
  const rows = await must(root.from("subscriptions").select("id").eq("professional_id", id).order("created_at"));
  if (rows.length > 1) await must(root.from("subscriptions").delete().in("id", rows.slice(1).map((r) => r.id)).select("id"));
  await elenis({ payment_status: "pending", billing_plan: "annual", total_amount: 84, monthly_price: 7, starts_at: inDays(0), ends_at: inDays(180), payment_verified_at: null });
}
const THREE = { payment_status: "pending", billing_plan: "monthly", total_amount: 30, monthly_price: 10 };
test.beforeEach(fresh);
test.afterAll(fresh);

test("Μ1 the pages say 6 or 12 months and nowhere 3, in both languages", async ({ page }) => {
  await page.goto("/professionals/pricing"); // before /en, because the site remembers the language
  await expect(page.locator("ul.prices").first().getByRole("listitem")).toHaveCount(2);
  for (const [lang, both] of [["", /6 ή 12 μήνες/], ["/en", /6 or 12 months/]] as const) {
    for (const path of ["/professionals", "/professionals/pricing", "/help/join-as-professional"]) {
      await page.goto(lang + path);
      const main = page.getByRole("main");
      if (path !== "/professionals") await expect(main).toContainText(both);
      await expect(main).not.toContainText(/(^|\D)3(,| ή| or)? ?(6|μήνες|months)/i);
    }
  }
});

test("Μ2 registration offers two, 12 is chosen, and an old link or old kept answers lead to 12", async ({ page }) => {
  const email = `plana.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(made.error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));

  const answers = { categoryId: "plumber", bookingMode: "date", billingPlan: "monthly", firstName: "Μήτσος", lastName: "Παλιός", phone: "2100000044", city: "Λάρισα" };
  const plans = page.getByRole("button", { name: /^(Καλύτερη τιμή)?\s*\d+ Μήνες/ });
  for (const old of ["kept answers", "link"]) {
    await page.goto("/register/professional");
    await page.evaluate(([data, owner]) => {
      localStorage.setItem("trustia_registration", JSON.stringify({ data, step: 4, ref: null, owner, savedAt: Date.now() }));
      sessionStorage.setItem("trustia_registration_tab", "1");
    }, [answers, made.data.user!.id] as const);
    await page.goto("/register/professional" + (old === "link" ? "?plan=monthly" : ""));
    const last = page.getByRole("heading", { name: "Όλα σωστά;" });
    // Kept answers open where they were left; a plan in the address starts from the first step, as before
    if (old === "kept answers") await expect(last).toBeVisible();
    for (let i = 0; i < 3 && !(await last.waitFor({ timeout: 3000 }).then(() => true, () => false)); i++)
      await page.getByRole("button", { name: "Επόμενο" }).click();
    await expect(last).toBeVisible();
    await expect(page.getByRole("main"), old).toContainText(/84\s€/);
    await page.getByRole("button", { name: /^Αλλαγή: Μετά τη δωρεάν/ }).click();
    await expect(plans).toHaveCount(2);
  }
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: "Φτιάξε το προφίλ μου" }).click();
  await expect(page).toHaveURL(/dashboard/);
  const [row] = await must(root.from("professionals").select("id, billing_plan").eq("user_id", made.data.user!.id));
  expect(row.billing_plan).toBe("annual");
  await must(root.from("professionals").update({ deleted_at: new Date().toISOString() }).eq("id", row.id).select("id"));
});

test("Μ3 whoever has 3 months, not paid yet, keeps them, may pay them, and may move to 6 or 12", async ({ as }) => {
  await elenis(THREE);
  const page = await as("pro2");
  await page.goto("/dashboard?tab=subscription");
  const main = page.getByRole("main");
  await expect(main.getByText("3 Μήνες", { exact: true })).toBeVisible();
  await expect(main.getByText(/Έχεις διαλέξει 3 μήνες και ισχύει κανονικά/)).toBeVisible();
  await expect(main).toContainText(/30\s€/);
  // The demo of the payment counts three months after the free ones
  await main.getByRole("button", { name: "Συνέχεια" }).click();
  await main.getByRole("button", { name: /^Δοκιμαστική πληρωμή/ }).click();
  const end = new Date((await elenis()).ends_at); end.setMonth(end.getMonth() + 3);
  await expect(main).toContainText(new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Athens" }).format(end));
  expect(await elenis(), "looking changes nothing").toMatchObject({ billing_plan: "monthly", total_amount: 30 });

  await expect(main.getByRole("radiogroup", { name: "Πλάνο συνδρομής" }).getByRole("radio")).toHaveCount(2);
  await expect(main.getByRole("radio", { name: /12 Μήνες/ })).toBeChecked();
  await main.getByRole("button", { name: "Επιλογή αυτού του πλάνου" }).click();
  await expect.poll(async () => (await elenis()).total_amount).toBe(84);
  await expect(main.getByText(/Έχεις διαλέξει 3 μήνες/)).toHaveCount(0);

  await page.goto("/en/dashboard?tab=subscription");
  await expect(page.getByRole("radiogroup", { name: "Subscription plan" }).getByRole("radio")).toHaveCount(2);
});

test("Μ4 whoever paid 3 months gets three, and renews with 6 or 12", async ({ as }) => {
  await elenis({ ...THREE, starts_at: inDays(-170), ends_at: inDays(-70) }); // free months over: the paid ones start today
  await elenis({ payment_status: "verified", payment_verified_at: inDays(0) });
  const paid = await elenis();
  const days = (Date.parse(paid.ends_at) - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(88); expect(days).toBeLessThan(93);
  expect(paid).toMatchObject({ billing_plan: "monthly", total_amount: 30 });

  await elenis({ ends_at: inDays(10) });
  const page = await as("pro2");
  await page.goto("/dashboard?tab=subscription");
  const main = page.getByRole("main");
  await expect(main.getByText("3 Μήνες", { exact: true })).toBeVisible();
  await expect(main.getByText("Ανανέωση συνδρομής")).toBeVisible();
  await expect(main.getByRole("radiogroup", { name: "Πλάνο συνδρομής" }).getByRole("radio")).toHaveCount(2);
  await main.getByRole("radio", { name: /6 Μήνες/ }).check();
  await main.getByRole("button", { name: "Επιλογή αυτού του πλάνου" }).click();
  await expect.poll(async () => (await elenis()).rows.length).toBe(2);
  expect(await elenis()).toMatchObject({ billing_plan: "semi", total_amount: 50, payment_status: "pending" });
});

test("Μ5 the database refuses 3 months to anybody who chooses now, also past the page", async () => {
  const db = await dbAs("pro2");
  const choose = async (plan: string, total: number) => (await db.rpc("choose_subscription_plan", { p_billing_plan: plan, p_expected_total: total })).error?.message;
  expect(await choose("monthly", 30)).toBe("unknown_plan");
  expect(await choose("semi", 50)).toBeUndefined();
  await elenis({ payment_status: "verified" }); // the paid months are added here
  await elenis({ ends_at: inDays(10) });
  expect(await choose("monthly", 30), "as a renewal").toBe("unknown_plan");
  expect((await elenis()).rows).toHaveLength(1);

  // A registration as a page from before the change would send it
  const email = `palia.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const c = visitor();
  expect((await c.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  const { error } = await c.rpc("register_professional", { p_first_name: "Παλιά", p_last_name: "Σελίδα", p_phone: "2100000045", p_email: email,
    p_category_id: "plumber", p_booking_mode: "date", p_billing_plan: "monthly", p_expected_total: 30, p_city: "Λάρισα",
    p_lat: null, p_lng: null, p_bio: null, p_price_text: null, p_ref_slug: null });
  expect(error).not.toBeNull();
  expect(await must(root.from("professionals").select("id").eq("user_id", made.data.user!.id)), "all or nothing").toEqual([]);
});

test("Μ6 the admin changes two prices; the old one of 3 months stays, and rises only if it would be cheaper by the month than 6", async ({ as }) => {
  const now = async () => Object.fromEntries((await must(root.from("subscription_prices").select("billing_plan, total").eq("tier", "trades"))).map((r) => [r.billing_plan, Number(r.total)]));
  const before = await now();
  const admin = await as("admin");
  const save = async (semi: string, annual: string) => {
    await admin.goto("/admin?tab=prices");
    const form = admin.locator("form").filter({ has: admin.locator("#price-trades-semi") });
    await expect(form.getByRole("textbox")).toHaveCount(2);
    await form.locator("#price-trades-semi").fill(semi);
    await form.locator("#price-trades-annual").fill(annual);
    await form.getByRole("button", { name: "Συνέχεια" }).click();
    await form.getByRole("button", { name: "Ναι, άλλαξε τις τιμές" }).click();
    await expect(admin.getByText("Οι νέες τιμές αποθηκεύτηκαν")).toBeVisible();
  };
  try {
    await save("52", "90");
    expect(await now()).toEqual({ monthly: 30, semi: 52, annual: 90 });
    await save("65", "90");
    expect(await now()).toEqual({ monthly: 32.5, semi: 65, annual: 90 });
    await admin.goto("/admin?tab=history&area=price");
    await expect(admin.getByText(/6 μήνες/).first()).toBeVisible();
    await expect(admin.getByRole("main")).not.toContainText("monthly");
  } finally {
    await save(String(before.semi), String(before.annual)); // from the page, so that the site forgets the prices it keeps in memory
    await must(root.from("subscription_prices").update({ total: before.monthly }).eq("tier", "trades").eq("billing_plan", "monthly").select("tier"));
  }
});

test("Μ7 today's price is called introductory before the first amount, and on the last step of the registration", async ({ page }) => {
  await page.goto("/professionals/pricing");
  const note = page.getByRole("region", { name: "Τιμή γνωριμίας" });
  await expect(note).toContainText("ποτέ όσο τρέχει η συνδρομή σου");
  await expect(note).toContainText("30 μέρες πριν");
  await expect(note).toContainText("Οι πρώτοι 100");
  expect((await note.boundingBox())!.y).toBeLessThan((await page.locator("ul.prices").first().boundingBox())!.y);
  await expect(page.locator("s, del"), "no crossed-out price: there is no other one").toHaveCount(0);

  await page.goto("/register/professional?category=plumber");
  const next = page.getByRole("button", { name: "Επόμενο" });
  await next.click(); await next.click();
  await page.getByLabel("Όνομα *").fill("Νίκος");
  await page.getByLabel("Επώνυμο *").fill("Δοκιμής");
  await page.getByLabel("Τηλέφωνο *").fill("2100000046");
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  await next.click();
  await expect(page.getByRole("heading", { name: "Όλα σωστά;" })).toBeVisible();
  await expect(page.getByText(/^Τιμή γνωριμίας\. Μπορεί να αλλάξει όταν ανανεώσεις/)).toBeVisible();
});

test("Μ8 the message before the end says the price and that it is introductory; whoever keeps a price reads that instead", async () => {
  const { id } = await pro("pro2");
  const words = (english = false) => sql(`SELECT private.price_words('${id}', ${english})`);
  expect(words()).toContain("Η τιμή σου σήμερα: 84 € για 12 μήνες, με ΦΠΑ. Είναι τιμή γνωριμίας: μπορεί να αλλάξει σε επόμενη ανανέωση");
  expect(words()).toContain("Οι πρώτοι 100 που θα πληρώσουν την κρατούν.");
  expect(words(true)).toContain("€84 for 12 months, VAT included. It is an introductory price");
  await elenis(THREE);
  expect(words()).toContain("30 € για 3 μήνες");

  // The clock itself, 29 days before the end. It is silent at night, so the hours are opened inside a transaction that is undone
  const told = (locked: boolean) => sql(`BEGIN;
    DO $$ BEGIN EXECUTE replace(pg_get_functiondef('private.run_member_clock()'::regprocedure), 'BETWEEN 9 AND 20', 'BETWEEN 0 AND 23'); END $$;
    DELETE FROM private.member_steps WHERE professional_id = '${id}';
    UPDATE subscriptions SET ends_at = now() + interval '29 days' WHERE professional_id = '${id}';
    ${locked ? `INSERT INTO private.member_terms (professional_id, locked_day) VALUES ('${id}', now()) ON CONFLICT (professional_id) DO UPDATE SET locked_day = now(), paused_at = null;` : ""}
    SELECT private.run_member_clock();
    SELECT body FROM notifications WHERE kind = 'period_ends' AND user_id = (SELECT user_id FROM professionals WHERE id = '${id}') ORDER BY created_at DESC LIMIT 1;
    ROLLBACK;`);
  expect(told(false)).toContain("Είναι τιμή γνωριμίας");
  expect(told(true)).toContain("κρατάς την τιμή σου");
  expect(told(true)).not.toContain("γνωριμίας");
});
