// Gaps 5 to 10 of the map of what can go wrong (migrations 155 to 159):
// a ban with a reason and an objection, somebody else's phone, a new name on
// old reviews, coming back after a deletion, a customer who is not welcome,
// the right to hide a dangerous profile, and the order of the reports.
import { createClient } from "@supabase/supabase-js";
import { API, KEY, PASSWORD, PEOPLE, cleanSlate, customerId, day, dbAs, expect, makeBooking, must, pro, root, signIn, test, visitor, watch, type Signed } from "./lib";
import { byUrgency } from "../../lib/report-order";
import { READY_ANSWERS, answerFor } from "../../lib/ready-answers";
import { STOP_REASONS } from "../../lib/stop-reasons";

let made: string[] = [];
test.beforeEach(cleanSlate);
// The people that a story makes go with it, so that the other stories find seven
test.afterEach(async () => {
  for (const id of made) {
    const mine = (await must(root.from("professionals").select("id").eq("user_id", id))).map((p) => p.id);
    for (const table of ["reviews", "subscriptions"]) await must(root.from(table).delete().in("professional_id", mine).select("id"));
    await must(root.from("professionals").delete().eq("user_id", id).select("id"));
    await root.auth.admin.deleteUser(id);
  }
  made = [];
  for (const who of ["pro", "pro2", "pro3"] as const) ok(await decide((await pro(who)).id, "active"));
});

const wait = { timeout: 15_000 };
const ok = (r: { error: { message: string } | null }) => expect(r.error?.message).toBeUndefined();
const phone = () => `69${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
type Fresh = Signed & { email: string };

async function fresh(email = `neos${Date.now()}${Math.floor(Math.random() * 1000)}@trustia.test`): Promise<Fresh> {
  const { data, error } = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  const c = createClient(API, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await c.auth.signInWithPassword({ email, password: PASSWORD });
  return Object.assign(c, { uid: data.user.id, email }) as unknown as Fresh;
}
const total = async () => Number((await must(root.from("subscription_prices").select("*").eq("tier", "trades").eq("billing_plan", "annual").single()) as { total: number }).total);
async function register(c: Fresh, number: string, last = "Δοκιμαστής", first = "Παύλος") {
  return c.rpc("register_professional", { p_first_name: first, p_last_name: last, p_phone: number, p_email: c.email, p_category_id: "plumber",
    p_booking_mode: "date", p_billing_plan: "annual", p_expected_total: await total(), p_city: "Θεσσαλονίκη" });
}
const own = async (c: Signed) => (await must(root.from("professionals").select("id, status, first_name, last_name, slug, returned_member").eq("user_id", c.uid).is("deleted_at", null).single())) as
  { id: string; status: string; first_name: string; last_name: string; slug: string; returned_member: boolean };
const kinds = async (uid: string) => (await must(root.from("notifications").select("kind").eq("user_id", uid))).map((n) => n.kind);
const waiting = async () => (await must((await dbAs("admin")).rpc("staff_profile_cases"))) as { id: string; professional_id: string; kind: string; details: Record<string, unknown>; other_name: string | null }[];
const review = async (professional_id: string, rating: number, who: "customer" | "customer2" = "customer") =>
  must(root.from("reviews").insert({ professional_id, customer_id: await customerId(who), type: "user", rating, text: "Δοκιμαστική κριτική" }).select("id"));
const decide = async (id: string, status: string, more = {}) => (await dbAs("admin")).rpc("staff_set_professional_status", { p_professional_id: id, p_status: status, ...more });

test("Τ1 a ban needs a reason; the professional reads it, objects once, and reads the answer", async ({ as }) => {
  const { id, slug, user_id } = await pro("pro3");
  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  const row = admin.locator("tr").filter({ has: admin.locator(`a[href$="/professional/${slug}"]`) });
  await row.getByRole("button", { name: /^Αποκλεισμός: / }).click();
  await row.getByRole("button", { name: "Ναι, απόκλεισε" }).click();
  await expect(row.getByRole("alert")).toContainText("Διάλεξε πρώτα την αιτία");
  await row.getByLabel("Αιτία").selectOption("false_info");
  await row.getByLabel(/Δυο λόγια/).fill("Η άδεια που γράφεις έχει λήξει.");
  await row.getByRole("button", { name: "Ναι, απόκλεισε" }).click();
  await expect(row.getByRole("button", { name: /^Ενεργοποίηση: / })).toBeVisible(wait);
  expect(await kinds(user_id)).toContain("profile_stopped");

  const mine = await as("pro3");
  await mine.goto("/dashboard");
  const box = mine.getByRole("alert").filter({ hasText: "δεν φαίνεται στο Trustia" });
  await expect(box).toContainText("γράφει κάτι που δεν ισχύει");
  await expect(box).toContainText("Η άδεια που γράφεις έχει λήξει.");
  await box.getByRole("button", { name: "Πες μας τη δική σου πλευρά" }).click();
  await box.getByLabel(/Τι πιστεύεις/).fill("Την ανανέωσα χθες.");
  await box.getByRole("button", { name: "Στείλε το" }).click();
  await expect(box).toContainText("Λάβαμε όσα μας έγραψες", wait);
  expect((await (await dbAs("pro3")).rpc("object_to_stop", { p_text: "Και κάτι ακόμα" })).error?.message, "once").toBe("already_said");

  await admin.goto("/admin?tab=professionals");
  const waits = admin.locator("#cases li").filter({ hasText: "Άννα Καθαρισμού" });
  await expect(waits).toContainText("Την ανανέωσα χθες.");
  await waits.getByRole("button", { name: /^Μένει κρυμμένο/ }).click();
  await waits.getByLabel(/Γιατί μένει/).fill("Στείλε μας τον νέο αριθμό και το ξαναβλέπουμε.");
  await waits.getByRole("button", { name: "Στείλε την απάντηση" }).click();
  await expect(admin.locator("#cases")).toHaveCount(0, wait);
  await mine.reload();
  await expect(box).toContainText("Στείλε μας τον νέο αριθμό");

  ok(await decide(id, "active"));
  await mine.reload();
  await expect(mine.getByRole("alert").filter({ hasText: "δεν φαίνεται στο Trustia" })).toHaveCount(0);
  expect(await kinds(user_id)).toEqual(expect.arrayContaining(["objection_answered", "profile_visible"]));
});

test("Τ2 no stop without a reason from the list, and nobody but the right staff sees or decides a case", async () => {
  const { id } = await pro("pro3");
  for (const more of [{}, { p_reason: "bad_review" }]) for (const status of ["banned", "inactive"])
    expect((await decide(id, status, more)).error?.message).toBe("reason_needed");
  expect((await decide(id, "banned", { p_reason: "terms", p_note: "  " })).error?.message).toBe("note_needed");
  expect((await decide(id, "banned", { p_reason: "terms", p_note: "x".repeat(501) })).error?.message).toBe("too_long");
  expect((await pro("pro3") as unknown as { status: string }).status).toBe("active");

  ok(await decide(id, "banned", { p_reason: "abuse" }));
  ok(await (await dbAs("pro3")).rpc("object_to_stop", { p_text: "Δεν ήμουν εγώ" }));
  const [open] = await waiting();
  for (const c of [visitor(), await dbAs("customer"), await dbAs("pro"), await dbAs("pro3")]) {
    expect((await c.rpc("staff_profile_cases")).data ?? []).toEqual([]);
    expect((await c.rpc("staff_answer_objection", { p_case_id: open.id, p_answer: "ναι" })).error).not.toBeNull();
    expect((await c.rpc("staff_decide_details", { p_case_id: open.id, p_yes: true })).error).not.toBeNull();
    expect((await c.rpc("staff_find_profile", { p_text: "Άννα" })).error).not.toBeNull();
    expect((await c.rpc("staff_hide_profile", { p_professional_id: id, p_why: "x" })).error).not.toBeNull();
    expect((await c.rpc("staff_undo_hide", { p_professional_id: id })).error).not.toBeNull();
  }
  // Somebody else's objection, and the tables themselves
  expect((await (await dbAs("pro")).rpc("object_to_stop", { p_text: "Για άλλον" })).error?.message).toBe("already_said");
  expect((await (await dbAs("pro")).rpc("my_profile_cases")).data).toEqual([]);
  const mine = (await must((await dbAs("pro3")).rpc("my_profile_cases"))) as Record<string, unknown>[];
  expect(Object.keys(mine[0]), "never who decided or who reported").not.toEqual(expect.arrayContaining(["created_by"]));
  // The owner can not switch it on alone
  await (await dbAs("pro3")).from("professionals").update({ status: "active", returned_member: true }).eq("id", id);
  expect(await must(root.from("professionals").select("status, returned_member").eq("id", id).single())).toEqual({ status: "banned", returned_member: false });
});

test("Τ3 a new account is visible at once, also with the phone of another profile: phones are mistyped and shared", async () => {
  for (const number of [phone(), "+30 210 000 0001", "2100000001"]) {
    const c = await fresh();
    ok(await register(c, number));
    expect((await own(c)).status, number).toBe("active");
    expect(await kinds(c.uid)).not.toContain("profile_waits");
  }
  expect(await waiting(), "and staff is not bothered").toEqual([]);
});

test("Τ4 deleting a badly reviewed profile: whoever comes back is visible, and staff may say it on the profile", async ({ page, as }) => {
  const number = phone();
  const first = await fresh();
  ok(await register(first, number));
  await review((await own(first)).id, 1);
  await review((await own(first)).id, 2, "customer2");
  ok(await first.rpc("delete_my_account"));

  const other = await fresh(); // the same phone says nothing
  ok(await register(other, number));
  expect(await waiting()).toEqual([]);

  const back = await fresh(first.email);
  ok(await register(back, phone(), "Επιστροφέας"));
  expect((await own(back)).status).toBe("active");
  expect(await must(back.rpc("my_profile_cases"))).toEqual([]);
  const [row] = await waiting();
  expect(row).toMatchObject({ kind: "returning", details: { was: "left", reviews: 2 } });
  expect(JSON.stringify(row), "no code").not.toMatch(/code/);
  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  await admin.locator("#cases li").filter({ hasText: "Επιστροφέας" }).getByRole("button", { name: /^Εντάξει, το είδα/ }).click();
  await expect(admin.locator("#cases")).toHaveCount(0, wait);
  expect(await own(back)).toMatchObject({ status: "active", returned_member: true });
  await page.goto(`/professional/${(await own(back)).slug}`);
  await expect(page.getByText("Ήταν μέλος και παλιότερα")).toBeVisible();

  // Somebody writes the address of another person on a bad profile and leaves: that person must not pay for it
  const victim = await fresh();
  const rival = await fresh();
  ok(await rival.rpc("register_professional", { p_first_name: "Κακός", p_last_name: "Αντίπαλος", p_phone: phone(), p_email: victim.email, p_category_id: "plumber",
    p_booking_mode: "date", p_billing_plan: "annual", p_expected_total: await total(), p_city: "Θεσσαλονίκη" }));
  await review((await own(rival)).id, 1);
  ok(await rival.rpc("delete_my_account"));
  ok(await register(victim, phone()));
  expect(await waiting()).toEqual([]);
});

test("Τ5 nothing is remembered about a good or an unreviewed profile", async () => {
  for (const stars of [null, 5]) {
    const number = phone();
    const first = await fresh();
    ok(await register(first, number));
    if (stars) await review((await own(first)).id, stars);
    ok(await first.rpc("delete_my_account"));
    const back = await fresh(first.email);
    ok(await register(back, number));
    expect((await own(back)).status, `stars: ${stars}`).toBe("active");
  }
});

test("Τ6 a stopped professional who comes back with the same email waits for a person; the phone alone says nothing", async ({ browser, problems, baseURL }) => {
  const number = phone();
  const first = await fresh();
  ok(await register(first, number));
  ok(await decide((await own(first)).id, "banned", { p_reason: "fraud" }));
  expect((await first.rpc("delete_my_account")).error?.message).toBe("stopped");
  const stranger = await fresh();
  ok(await register(stranger, number, "Άλλος"));
  expect((await own(stranger)).status).toBe("active");
  expect(await waiting()).toEqual([]);

  // Another account that writes the same address
  const back = await fresh();
  ok(await back.rpc("register_professional", { p_first_name: "Παύλος", p_last_name: "Ξανά", p_phone: phone(), p_email: first.email.toUpperCase(), p_category_id: "plumber",
    p_booking_mode: "date", p_billing_plan: "annual", p_expected_total: await total(), p_city: "Θεσσαλονίκη" }));
  expect((await own(back)).status).toBe("inactive");
  expect((await waiting())[0]).toMatchObject({ kind: "returning", details: { was: "stopped" }, other_name: "Παύλος Δοκιμαστής" });
  const page = await (await browser.newContext({ baseURL, locale: "el-GR" })).newPage();
  watch(page, problems);
  await signIn(page, back.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/dashboard");
  await expect(page.getByRole("status").filter({ hasText: "περιμένει μια ματιά" })).toContainText("με το ίδιο email");
  await page.context().close();
  // A payment must not open the door either
  await root.from("subscriptions").update({ payment_status: "verified" }).eq("professional_id", (await own(back)).id);
  expect((await own(back)).status).toBe("inactive");
});

test("Τ7 a new name on old reviews waits; accents, capitals and profiles without reviews do not", async ({ browser, problems, baseURL, as }) => {
  const c = await fresh();
  ok(await register(c, phone()));
  const rename = async (first_name: string, last_name: string, more = {}) => ok(await c.from("professionals").update({ first_name, last_name, ...more }).eq("user_id", c.uid));
  await rename("Παύλος", "Πρώτος");
  expect((await own(c)).last_name, "no reviews yet").toBe("Πρώτος");
  await review((await own(c)).id, 5);
  await rename("ΠΑΥΛΟΣ", "ΠΡΩΤΟΣ");
  expect((await own(c)).last_name).toBe("ΠΡΩΤΟΣ");

  const page = await (await browser.newContext({ baseURL, locale: "el-GR" })).newPage();
  watch(page, problems);
  await signIn(page, c.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await rename("Στέλιος", "Αγοραστής", { bio: "Νέο κείμενο" });
  await page.goto("/dashboard");
  await expect(page.getByRole("status").filter({ hasText: "Η αλλαγή σου περιμένει" })).toContainText("Στέλιος Αγοραστής");
  await page.context().close();
  expect(await must(root.from("professionals").select("last_name, bio").eq("user_id", c.uid).single())).toEqual({ last_name: "ΠΡΩΤΟΣ", bio: "Νέο κείμενο" });

  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  const row = admin.locator("#cases li").filter({ hasText: "Στέλιος Αγοραστής" });
  await row.getByRole("button", { name: /^Όχι, μένει/ }).click();
  await expect(admin.locator("#cases")).toHaveCount(0, wait);
  expect((await own(c)).last_name).toBe("ΠΡΩΤΟΣ");
  await rename("Παύλος", "Πρώτος-Νικολάου");
  ok(await (await dbAs("admin")).rpc("staff_decide_details", { p_case_id: (await waiting())[0].id, p_yes: true }));
  expect((await own(c)).last_name).toBe("Πρώτος-Νικολάου");

  // The phone is never held
  await c.from("professionals").update({ phone: "210 0000001" }).eq("user_id", c.uid);
  expect((await must(root.from("professionals").select("phone").eq("user_id", c.uid).single())).phone).toContain("0000001");
  expect(await waiting()).toEqual([]);
});

test("Τ8 no more requests from one customer: requests stop, a review and the booked job do not", async ({ as }) => {
  const done = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const booked = await makeBooking("customer", "pro2", { status: "confirmed" });
  const page = await as("pro2");
  await page.goto(`/bookings/${done.id}`);
  await page.getByRole("button", { name: /Μη δέχομαι άλλα αιτήματα/ }).click();
  await page.getByRole("button", { name: "Ναι, μη δέχομαι άλλα" }).click();
  await expect(page.getByText("Δεν το λέμε στον πελάτη.")).toBeVisible(wait);
  await expect(page.getByRole("button", { name: "Δέχομαι πάλι αιτήματα" })).toBeVisible(wait);

  const c = await dbAs("customer"), { id } = await pro("pro2");
  const ask = async () => c.from("bookings").insert({ customer_id: await customerId("customer"), professional_id: id, booking_date: day(4), booking_mode: "date", customer_name: "Μαρία" }).select("id");
  expect((await ask()).error?.message).toBe("not_for_you");
  expect((await must(root.from("bookings").select("status").eq("id", booked.id).single())).status).toBe("confirmed");
  ok(await c.from("reviews").insert({ professional_id: id, customer_id: await customerId("customer"), type: "user", rating: 2, text: "Η γνώμη μου" }));
  expect(await kinds(c.uid), "the customer is not told").toEqual([]);
  // Only this customer, and only by this professional
  await makeBooking("customer2", "pro2");
  for (const who of ["customer", "customer2", "pro"] as const) {
    expect((await (await dbAs(who)).rpc("block_customer", { p_booking_id: done.id, p_on: false })).error?.message, who).toBe("not_yours");
    expect((await (await dbAs(who)).rpc("customer_standing", { p_booking_id: done.id })).data, who).toEqual([]);
  }
  const customer = await as("customer");
  await customer.goto(`/bookings/${done.id}`);
  await expect(customer.getByText("Κάτι δεν πάει καλά με τον πελάτη;")).toHaveCount(0);

  await page.getByRole("button", { name: "Δέχομαι πάλι αιτήματα" }).click();
  await expect(page.getByRole("button", { name: /Μη δέχομαι άλλα αιτήματα/ })).toBeVisible(wait);
  ok(await ask());
});

test("Τ9 a report about a customer reaches staff first, and the professional hears how it ended", async ({ as }) => {
  const job = await makeBooking("customer", "pro2", { status: "confirmed" });
  await must(root.from("reports").insert({ reporter_id: (await dbAs("customer2")).uid, target_type: "professional", target_id: (await pro("pro")).id, reason: "spam", created_at: new Date(Date.now() - 9e6).toISOString() }).select("id"));
  const page = await as("pro2");
  await page.goto(`/bookings/${job.id}`);
  await page.getByRole("button", { name: "Αναφορά πελάτη" }).click();
  await page.getByLabel("Με απείλησε ή κινδύνεψα").check();
  await expect(page.getByRole("link", { name: "100", exact: true })).toBeVisible();
  await page.getByLabel("Πες μας τι ξέρεις").fill("Με απείλησε με μαχαίρι.");
  await page.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(page.getByText("Η αναφορά σου περιμένει να τη δούμε.")).toBeVisible(wait);

  const me = await dbAs("pro2"), args = { p_booking_id: job.id, p_reason: "customer_abuse", p_details: "ξανά" };
  expect((await me.rpc("report_customer", args)).error?.message).toBe("already_reported");
  expect((await me.rpc("report_customer", { ...args, p_reason: "did_not_pay" })).error?.message).toBe("reason_needed");
  expect((await (await dbAs("customer")).rpc("report_customer", args)).error?.message).toBe("not_yours");

  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  const text = await admin.locator("main").innerText();
  expect(text.indexOf("Απειλή ή κίνδυνος από πελάτη"), "danger before an older spam report").toBeLessThan(text.indexOf("Spam"));
  expect(text).toContain("Πρώτα αυτό");
  await admin.getByRole("button", { name: "Επίλυση" }).first().click();
  await expect.poll(async () => kinds(me.uid), wait).toContain("report_answered");
  const [told] = await must(root.from("notifications").select("body").eq("user_id", me.uid).eq("kind", "report_answered"));
  expect(told.body).not.toMatch(/Μαρία/);
});

test("Τ10 one person may hide a dangerous profile, and only that", async ({ as }) => {
  const admin = await dbAs("admin"), helper = await dbAs("customer2");
  // Somebody new: the five hidden in a day are counted, and go with the profile
  const person = await fresh();
  ok(await register(person, "2310 555 777", "Κινδυνάκης"));
  const target = { ...await own(person), user_id: person.uid }, status = async () => (await own(person)).status;
  expect((await must(root.from("role_permissions").select("role_id").eq("permission", "pros.hide"))), "given to nobody").toEqual([]);
  const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: `Κίνδυνος ${Date.now()}`, p_description: "", p_grants: [{ permission: "pros.hide", scopeType: "all", scopeId: "" }] })) as string;
  await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }));
  try {
    const page = await as("customer2");
    await page.goto("/admin?tab=danger");
    await page.getByLabel(/Όνομα, τηλέφωνο/).fill(`https://www.trustia.gr/professional/${target.slug}`);
    await page.getByRole("button", { name: "Βρες το" }).click();
    await page.getByRole("button", { name: /^Κρύψε το προφίλ: Παύλος/ }).click();
    await page.getByLabel(/Τι έμαθες/).fill("Απείλησε πελάτη.");
    await page.getByRole("button", { name: "Κρύψε το τώρα" }).click();
    await expect(page.getByText("Το έκρυψες. Περιμένει έναν Global admin.")).toBeVisible(wait);
    expect(await status()).toBe("inactive");
    expect(await kinds(admin.uid)).toContain("profile_hidden");
    // What they wrote is for staff: the professional reads only the reason
    const [told] = await must(root.from("notifications").select("body").eq("user_id", target.user_id).eq("kind", "profile_stopped"));
    expect(told.body).not.toContain("Απείλησε");

    // Nothing else opens with this right
    expect((await helper.rpc("staff_set_professional_status", { p_professional_id: target.id, p_status: "active" })).error?.message).toBe("not_allowed");
    expect((await helper.rpc("staff_profile_cases")).data).toEqual([]);
    expect((await helper.rpc("staff_reports")).data ?? []).toEqual([]);
    const [seen] = await must(helper.rpc("staff_find_profile", { p_text: "+302310555777" }));
    expect(Object.keys(seen).sort()).toEqual(["category_id", "city", "id", "mine", "name", "slug", "status"]);

    await page.getByRole("button", { name: /^Ήταν λάθος: Παύλος/ }).click();
    await expect.poll(status, wait).toBe("active");
    // Once a Global admin has decided, the helper can not undo it
    ok(await helper.rpc("staff_hide_profile", { p_professional_id: target.id, p_why: "Ξανά" }));
    ok(await decide(target.id, "banned", { p_reason: "danger" }));
    expect((await helper.rpc("staff_undo_hide", { p_professional_id: target.id })).error?.message).toBe("case_changed");
    // Five in a day, so that a stolen account does not empty the site
    for (let i = 0; i < 3; i++) {
      ok(await decide(target.id, "active"));
      ok(await helper.rpc("staff_hide_profile", { p_professional_id: target.id, p_why: "Ξανά" }));
    }
    ok(await decide(target.id, "active"));
    expect((await helper.rpc("staff_hide_profile", { p_professional_id: target.id, p_why: "Έκτη" })).error?.message).toBe("too_many");
  } finally {
    await admin.rpc("remove_staff_member", { p_user_id: helper.uid, p_role_id: group });
    await admin.rpc("delete_staff_group", { p_id: group });
  }
});

test("Τ11 a ready answer is put in the box, keeps what was typed, and waits for a person", async ({ as }) => {
  const [m] = await must(root.from("contact_messages").insert({ name: "Τάσος", email: "tasos@trustia.test", message: "Σβήστε την κριτική!" }).select("id"));
  const admin = await as("admin");
  await admin.goto(`/admin?tab=inbox&m=${m.id}`);
  const box = admin.getByLabel("Κείμενο απάντησης");
  await box.fill("Γεια σου Τάσο,");
  await admin.getByLabel("Έτοιμη απάντηση").selectOption("bad-review");
  await expect(box).toHaveValue(/^Γεια σου Τάσο,\n\nΚαλησπέρα,[\s\S]*δεν σβήνουμε κριτικές/);
  expect((await must(root.from("contact_message_entries").select("id").eq("message_id", m.id).eq("kind", "out")))).toEqual([]);
  await root.from("contact_messages").delete().eq("id", m.id);
});

test("Τ12 the lists agree with the database, and the order is danger, somebody else's details, the oldest", async () => {
  const { id } = await pro("pro3");
  for (const reason of Object.keys(STOP_REASONS)) ok(await decide(id, "banned", { p_reason: reason, p_note: "λόγια" }));
  ok(await decide(id, "active"));
  const report = (reason: string, created_at: string, status = "pending") => ({ reason, created_at, status });
  expect(byUrgency([report("spam", "2"), report("scam", "1"), report("danger", "0", "resolved"), report("personal_info", "9"), report("identity", "8"), report("customer_danger", "7")]).map((r) => r.reason))
    .toEqual(["customer_danger", "identity", "personal_info", "scam", "spam", "danger"]);
  expect(answerFor(READY_ANSWERS[0], "Please delete this")).toMatch(/^Hello/);
  expect(answerFor(READY_ANSWERS[0], "Σβήστε το review")).toMatch(/^Καλησπέρα/);
});

const setting = (key: string, value: number) => must(root.from("platform_settings").update({ value }).eq("key", key).select("key"));
const told = async (uid: string, kind: string) => (await must(root.from("notifications").select("title, body").eq("user_id", uid).eq("kind", kind))) as { title: string; body: string }[];

test("Τ13 many disagreements in a few days stop nothing by themselves: staff hears at once and stops the requests with one press", async ({ as }) => {
  const boss = await dbAs("pro2");
  const { id } = await pro("pro2");
  const admin = await dbAs("admin");
  const before = (await must(root.from("professionals").select("booking_enabled").eq("id", id).single())).booking_enabled;
  const reports = async () => (await must(root.from("reports").select("status").eq("reason", "did_it_happen"))).map((r) => r.status);
  /** The customer says no, the professional says yes */
  const disagree = async (who: "customer" | "customer2", ago: number) => {
    const b = await makeBooking(who, "pro2", { status: "confirmed", booking_date: day(-ago) });
    ok(await (await dbAs(who)).rpc("booking_action", { p_booking_id: b.id, p_action: "not_happened" }));
    ok(await boss.rpc("booking_action", { p_booking_id: b.id, p_action: "happened" }));
  };
  const request = async () => (await root.from("bookings").insert({ customer_id: await customerId("customer"), professional_id: id, customer_name: "Μαρία", booking_date: day(9), booking_mode: "date", status: "pending" }).select("id")).error?.message;
  const paused = async () => (await waiting()).filter((c) => c.professional_id === id && c.kind === "many_disagreements");
  await setting("disagreements_to_pause", 2);
  try {
    const booked = await makeBooking("customer2", "pro2", { status: "confirmed", booking_date: day(6), start_time: "10:00", end_time: "11:00" });
    // The same customer twice counts once
    await disagree("customer", 1); await disagree("customer", 2);
    expect(await paused()).toHaveLength(0);
    await disagree("customer2", 1);
    const [found] = await paused();
    expect(found.details).toEqual({ customers: 2, days: 7, new_accounts: 2 });
    // Five made-up customers must not stop anybody, nor worry them
    expect(await request()).toBeUndefined();
    expect(await told(boss.uid, "requests_paused")).toEqual([]);
    expect(await must(boss.rpc("my_profile_cases"))).toEqual([]);
    for (const c of [visitor(), await dbAs("customer"), boss]) expect((await c.rpc("staff_pause_requests", { p_case_id: found.id })).error).not.toBeNull();
    const staff = await as("admin");
    await staff.goto("/admin?tab=professionals");
    const row = staff.locator("#cases li").filter({ hasText: "Πολλές διαφωνίες" });
    await expect(row).toContainText("2 από 2");
    await row.getByRole("button", { name: /^Σταμάτα τα νέα αιτήματα/ }).click();
    const yes = row.getByRole("button", { name: /^Ναι/ });
    if (await yes.isVisible().catch(() => false)) await yes.click();
    await expect(row).toContainText("δεν δέχεται νέα αιτήματα", wait);
    expect((await admin.rpc("staff_pause_requests", { p_case_id: found.id })).error?.message, "once").toBe("case_changed");
    expect(await reports(), "one matter in one place").not.toContain("pending");
    expect(await request()).toContain("not_for_you");
    expect(await must(root.from("professionals").select("status, booking_enabled").eq("id", id).single())).toEqual({ status: "active", booking_enabled: false });
    expect((await must(root.from("bookings").select("status").eq("id", booked.id).single())).status, "what is booked stands").toBe("confirmed");
    expect(await told(boss.uid, "requests_paused")).toHaveLength(1);
    expect(await told(admin.uid, "look_needed")).toHaveLength(1);
    // Turning it on by hand, past the site, does not open the requests
    await boss.from("professionals").update({ booking_enabled: true }).eq("id", id);
    expect(await request()).toContain("not_for_you");

    const mine = await as("pro2");
    await mine.goto("/dashboard");
    const box = mine.getByRole("status").filter({ hasText: "Τα νέα αιτήματα σταμάτησαν" });
    await box.getByRole("button", { name: "Πες μας τη δική σου πλευρά" }).click();
    await box.getByLabel(/Τι πιστεύεις/).fill("Ήμουν εκεί και τις δύο φορές.");
    await box.getByRole("button", { name: "Στείλε το" }).click();
    await expect(box).toContainText("Λάβαμε όσα μας έγραψες", wait);

    await staff.reload();
    await expect(row).toContainText("Ήμουν εκεί και τις δύο φορές.");
    await row.getByRole("button", { name: /^Να δέχεται ξανά αιτήματα/ }).click();
    const sure = row.getByRole("button", { name: /^Ναι/ });
    if (await sure.isVisible().catch(() => false)) await sure.click();
    await expect(staff.locator("#cases")).toHaveCount(0, wait);
    expect(await told(boss.uid, "requests_open")).toHaveLength(1);
    expect((await must(root.from("professionals").select("booking_enabled").eq("id", id).single())).booking_enabled).toBe(before);
    expect(await request()).toBeUndefined();
    // What a person has looked at does not count again
    await disagree("customer", 3);
    expect(await paused()).toHaveLength(0);
    // The automatic stop is a setting
    await must(root.from("platform_settings").update({ value: true }).eq("key", "disagreements_auto_stop").select("key"));
    await disagree("customer2", 4);
    expect(await paused()).toMatchObject([{ details: { paused: true } }]);
    expect(await request()).toContain("not_for_you");
    ok(await decide(id, "active"));
    // With 0 nobody is told
    await setting("disagreements_to_pause", 0);
    await disagree("customer2", 3);
    expect(await paused()).toHaveLength(0);
  } finally {
    await setting("disagreements_to_pause", 5);
    await must(root.from("platform_settings").update({ value: false }).eq("key", "disagreements_auto_stop").select("key"));
    await root.from("professionals").update({ booking_enabled: before }).eq("id", id);
  }
});

test("Τ14 after a ban the customers hear of complaints only if complaints were the reason, never details or money", async ({ as }) => {
  const { id } = await pro("pro2");
  const customer = await dbAs("customer");
  for (const [reason, first] of [["complaints", "Κλείσαμε τον λογαριασμό αυτού του επαγγελματία ύστερα από παράπονα χρηστών."], ["fraud", "Ο επαγγελματίας δεν είναι πια στο Trustia."]] as const) {
    await cleanSlate();
    const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(6), start_time: "10:00", end_time: "11:00" });
    ok(await decide(id, "banned", { p_cancel_jobs: true, p_reason: reason, p_note: "Μυστική σημείωση" }));
    const [y, m, d] = day(6).split("-");
    expect((await told(customer.uid, "cancelled_by_trustia")).map((n) => n.body)).toEqual([`${first} Το ραντεβού σου στις ${d}/${m}/${y} ακυρώθηκε. Δες άλλους κοντά σου.`]);
    expect(await told(customer.uid, "cancelled_by_professional")).toEqual([]);
    const page = await as("customer");
    await page.goto(`/bookings/${b.id}`);
    await expect(page.getByText("Ο επαγγελματίας δεν είναι πια στο Trustia.")).toBeVisible();
    // "See others near you" must be true: the profile is hidden, the others are offered all the same
    await expect(page.getByText(/Μπορούν να σε βοηθήσουν κοντά σου|Δεν βρήκαμε άλλον της ίδιας κατηγορίας κοντά/)).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/παράπονα|εξαπάτηση|Μυστική/);
    ok(await decide(id, "active"));
  }
});

test("Τ15 beside a request the professional reads one fact: a new account, or how many appointments were done", async ({ as }) => {
  const [a, b] = [await makeBooking("customer", "pro2"), await makeBooking("customer2", "pro2")];
  for (const ago of [3, 9]) await makeBooking("customer", "pro", { status: "completed", booking_date: day(-ago) });
  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  await expect(page.getByText("Έχει κάνει 2 ραντεβού")).toHaveCount(1);
  await expect(page.getByText("Νέος λογαριασμός")).toHaveCount(1);
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByText("Νέος λογαριασμός")).toBeVisible();
  await must(root.from("customers").update({ created_at: new Date(Date.now() - 30 * 864e5).toISOString() }).eq("id", await customerId("customer2")).select("id"));
  await page.reload();
  await expect(page.getByText("Νέος λογαριασμός"), "an old account without appointments: nothing").toHaveCount(0);
  await must(root.from("customers").update({ created_at: new Date().toISOString() }).eq("id", await customerId("customer2")).select("id"));
  // Only about the caller's own requests
  for (const c of [await dbAs("customer"), await dbAs("pro")]) expect((await c.rpc("customer_facts", { p_booking_id: a.id })).data).toEqual([]);
  expect((await visitor().rpc("customer_facts")).error).not.toBeNull();
});

test("Τ16 after a report of danger, deleting the account does not hide who it was; a dismissed report keeps nothing", async ({ as }) => {
  const admin = await dbAs("admin"), number = phone(), wrong = phone();
  const people = async (c: Signed = admin) => (await must(c.rpc("staff_danger_people"))) as { report_id: string; name: string; phone: string; email: string }[];
  const report = async (target_id: string) => (await must(root.from("reports").insert({ target_type: "professional", target_id, reason: "danger", details: "Δοκιμή",
    reporter_id: (await dbAs("customer2")).uid }).select("id").single())).id as string;
  const bad = await fresh(), good = await fresh();
  ok(await register(bad, number, "Απειλητικός"));
  ok(await register(good, wrong, "Αθώος"));
  const about = await report((await own(bad)).id), mistake = await report((await own(good)).id);
  expect(await people(), "nothing while the accounts are there").toEqual([]);
  ok(await admin.rpc("staff_set_report_status", { p_report_id: mistake, p_status: "dismissed" }));
  ok(await bad.rpc("delete_my_account"));
  ok(await good.rpc("delete_my_account"));
  expect(await people()).toEqual([expect.objectContaining({ report_id: about, name: "Παύλος Απειλητικός", phone: expect.stringContaining(number.slice(-4)), email: bad.email })]);
  for (const who of ["customer2", "pro"] as const) expect(await people(await dbAs(who)), who).toEqual([]);

  const page = await as("admin");
  await page.goto("/admin?tab=reports");
  await expect(page.getByText("Ο λογαριασμός διαγράφηκε.")).toContainText(bad.email);
  // Settled as true: it stays. Dismissed later: it goes, and does not come back
  ok(await admin.rpc("staff_set_report_status", { p_report_id: about, p_status: "resolved" }));
  expect(await people()).toHaveLength(1);
  ok(await admin.rpc("staff_set_report_status", { p_report_id: about, p_status: "dismissed" }));
  ok(await admin.rpc("staff_set_report_status", { p_report_id: about, p_status: "pending" }));
  expect(await people()).toEqual([]);

  // A customer: the name and phone of the booking, which a cancelled request may lose first
  const person = await fresh();
  const customer = (await must(root.from("customers").select("id").eq("user_id", person.uid).single())).id;
  const job = await makeBooking("customer", "pro2", { status: "confirmed", customer_id: customer, customer_name: "Κώστας Πελάτης", customer_phone: "6900000123" });
  ok(await (await dbAs("pro2")).rpc("report_customer", { p_booking_id: job.id, p_reason: "customer_danger", p_details: "Με απείλησε." }));
  ok(await person.rpc("delete_my_account"));
  expect(await people()).toEqual([expect.objectContaining({ name: "Κώστας Πελάτης", phone: "6900000123", email: person.email })]);
});
