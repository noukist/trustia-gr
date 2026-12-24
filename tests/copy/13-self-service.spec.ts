// Help pages, and what people do alone instead of writing to us: help,
// contact limit, another category, delete my account (migration 046)
import { test, expect, API, KEY, PASSWORD, bookingStatus, cleanSlate, customerId, day, dbAs, makeBooking, must, pro, root, signIn, visitor } from "./lib";
import { ARTICLES } from "../../lib/help/articles";
import { createClient } from "@supabase/supabase-js";

test.beforeEach(cleanSlate);

const DOT = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==", "base64");

/** Somebody new, whom the test may delete. Their own connection comes along */
async function someone(name: string) {
  const email = `svinei.${Date.now()}.${Math.floor(Math.random() * 1e6)}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (made.error) throw made.error;
  const db = createClient(API, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await db.auth.signInWithPassword({ email, password: PASSWORD });
  if (signed.error) throw signed.error;
  const uid = made.data.user!.id;
  const customer = (await must(root.from("customers").select("id").eq("user_id", uid).single())).id as string;
  return { email, uid, db, customer };
}
const files = async (bucket: string, uid: string) => (await must(root.storage.from(bucket).list(uid))).length;

test("Β3 every help article opens in both languages, and its links work", async ({ page }) => {
  const links = new Set<string>();
  ARTICLES.forEach((a) => a.links?.forEach((l) => links.add(l.href)));
  // All the Greek ones first: after an English page the site remembers English
  for (const [i, prefix] of ["", "/en"].entries()) {
    for (const a of ARTICLES) {
      const res = await page.request.get(`${prefix}/help/${a.slug}`);
      expect(res.status(), a.slug).toBe(200);
      const html = await res.text();
      expect(html).toContain(a.title[i].slice(0, 20));
      expect(html, `${a.slug}: a number was not filled in`).not.toMatch(/\{(free|early|places|answer|grace)\}/);
    }
  }
  for (const href of links) expect((await page.request.get(href)).status(), href).toBe(200);
  expect((await page.request.get("/help/den-yparxei")).status()).toBe(404);
});

test("Β4 the search answers in the visitor's own words, and a person is always one press away", async ({ page }) => {
  await page.goto("/help");
  const box = page.locator("#help-search");
  await box.fill("pos akirono to rantevou");
  await page.getByRole("link", { name: /Πώς αλλάζω ή ακυρώνω ένα ραντεβού/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ακυρώνω");
  await page.goto("/help");
  await box.fill("συνταγή για μουσακά");
  await expect(page.getByText("Δεν βρήκαμε κάτι γι' αυτό")).toBeVisible();
  await page.getByRole("link", { name: "Γράψε σε άνθρωπο" }).click();
  await expect(page).toHaveURL(/\/contact/);
});

test("Β5 the contact form offers an answer, promises what we can keep, and has a limit", async ({ page }) => {
  const email = `polla.${Date.now()}@trustia.test`;
  await page.goto("/contact");
  await expect(page.locator("main").first()).not.toContainText("24");
  const send = async (text: string) => {
    await page.goto("/contact");
    await page.getByPlaceholder("Το όνομά σας").fill("Πολυλογάς");
    await page.getByPlaceholder("email@example.com").fill(email);
    await page.locator("form textarea").fill(text);
  };
  await send("Δεν μπορώ να συνδεθώ, ξέχασα τον κωδικό");
  await expect(page.getByRole("link", { name: /Δεν μπορώ να συνδεθώ/ })).toBeVisible();
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText("2 εργάσιμες, στο")).toBeVisible();

  const row = { name: "Πολυλογάς", email: email.toUpperCase(), subject: "", message: "ξανά", locale: "el" };
  for (let i = 0; i < 4; i++) expect((await visitor().from("contact_messages").insert(row)).error).toBeNull();
  expect((await visitor().from("contact_messages").insert(row)).error?.message).toBe("too_many");
  await send("Έκτο μήνυμα");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("alert").filter({ hasText: "αρκετές φορές σήμερα" })).toBeVisible();
  // Somebody else is not affected
  expect((await visitor().from("contact_messages").insert({ ...row, email: `allos.${email}` })).error).toBeNull();
});

test("Ε20 another category alone, but not to another price and not with reviews of the old one", async ({ as }) => {
  const p = await pro("pro3"); // house-cleaning, no history
  // Changes of an earlier run on the same copy would count for the limit
  await must(root.from("audit_log").delete().eq("action", "professional.category").select("id"));
  try {
    const page = await as("pro3");
    await page.goto("/dashboard?tab=profile");
    await page.getByRole("button", { name: "Αλλαγή κατηγορίας" }).click();
    await expect(page.locator("#new-category option[value=plumber]")).toHaveCount(0); // another price
    await page.locator("#new-category").selectOption("ironing");
    await page.getByRole("button", { name: "Αλλαγή", exact: true }).click();
    await expect.poll(async () => (await pro("pro3")).category_id).toBe("ironing");
    await expect(page.getByText("Σιδέρωμα").first()).toBeVisible();

    const db = await dbAs("pro3");
    const change = async (id: string) => (await db.rpc("change_my_category", { p_category_id: id })).error?.message;
    expect(await change("plumber")).toBe("other_price");
    expect(await change("den-yparxei")).toBe("unknown_category");
    await makeBooking("customer", "pro3");
    expect(await change("house-cleaning")).toBe("has_history");
    await cleanSlate();
    expect(await change("house-cleaning")).toBeUndefined();
    expect(await change("ironing")).toBeUndefined();
    expect(await change("house-cleaning")).toBe("too_many");
    // Nobody without a profile, nobody without a sign-in
    expect((await (await dbAs("customer")).rpc("change_my_category", { p_category_id: "ironing" })).error?.message).toBe("not_yours");
    expect((await visitor().rpc("change_my_category", { p_category_id: "ironing" })).error).not.toBeNull();
  } finally {
    await must(root.from("professionals").update({ category_id: "house-cleaning" }).eq("id", p.id).select("id"));
  }
});

test("Π30 a customer deletes the account: nothing of the person stays, others keep theirs", async ({ page }) => {
  const name = "Σβησμένη Πελάτισσα";
  const me = await someone(name);
  const p = await pro("pro2");
  const book = (extra: object) => must(root.from("bookings").insert({
    customer_id: me.customer, professional_id: p.id, customer_name: name, customer_phone: "6900000000", address: "Οδός Μυστική 1",
    description: "ιδιωτικό", booking_date: day(3), booking_mode: "date", status: "pending", ...extra }).select("id").single());
  const waiting = await book({}), accepted = await book({ status: "confirmed", booking_date: day(4) });
  const done = await book({ status: "completed", booking_date: day(-4) }), other = await makeBooking("customer2", "pro2", { booking_date: day(5) });
  await must(root.from("reviews").insert({ customer_id: me.customer, professional_id: p.id, booking_id: done.id, rating: 5, text: "Τέλεια", type: "verified" }).select("id"));
  await must(root.from("customer_addresses").insert({ customer_id: me.customer, address: "Οδός Μυστική 1", city: "Αθήνα" }).select("id"));
  await must(root.from("favorites").insert({ customer_id: me.customer, professional_id: p.id }).select("id"));
  expect((await me.db.storage.from("reviews").upload(`${me.uid}/a.jpg`, DOT, { contentType: "image/jpeg" })).error).toBeNull();

  await signIn(page, me.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/profile");
  await page.getByRole("button", { name: "Θέλω να τον διαγράψω" }).click();
  const last = page.getByRole("button", { name: "Οριστική διαγραφή" });
  await expect(last).toBeDisabled();
  await page.getByRole("checkbox", { name: /Καταλαβαίνω/ }).check();
  await last.click();
  await expect(page.getByRole("heading", { name: "Ο λογαριασμός σου διαγράφηκε" })).toBeVisible();
  await page.goto("/profile");
  await expect(page).toHaveURL(/login/);

  // The other side: told about the two open ones, without the name
  expect([await bookingStatus(waiting.id), await bookingStatus(accepted.id), await bookingStatus(done.id), await bookingStatus(other.id)])
    .toEqual(["cancelled", "cancelled", "completed", "pending"]);
  const told = await must(root.from("notifications").select("title, body, kind").eq("user_id", p.user_id));
  expect(told.filter((n) => n.kind === "cancelled_by_customer")).toHaveLength(2);

  // No trace of the person in anything a table of theirs or of the other side holds
  const everything = JSON.stringify([
    await must(root.from("customers").select("*").eq("id", me.customer)), await must(root.from("bookings").select("*").eq("customer_id", me.customer)),
    await must(root.from("customer_addresses").select("*").eq("customer_id", me.customer)), await must(root.from("favorites").select("*").eq("customer_id", me.customer)),
    told, (await root.auth.admin.getUserById(me.uid)).data.user ?? "no user",
  ]);
  for (const trace of [name, me.email, "6900000000", "Μυστική", "ιδιωτικό"]) expect(everything, trace).not.toContain(trace);
  expect(await files("reviews", me.uid)).toBe(0);
  // The review still counts
  expect((await must(root.from("reviews").select("rating, text").eq("customer_id", me.customer)))).toEqual([{ rating: 5, text: "Τέλεια" }]);
  await page.goto(`/professional/${p.slug}`);
  await expect(page.getByText("Τέλεια")).toBeVisible();
  await expect(page.getByText("Ανώνυμος").first()).toBeVisible();

  // Nobody gets in any more, and the address is free again
  expect((await visitor().auth.signInWithPassword({ email: me.email, password: PASSWORD })).error).not.toBeNull();
  expect((await root.auth.admin.createUser({ email: me.email, password: PASSWORD, email_confirm: true })).error).toBeNull();
});

test("Ε21 a professional deletes the account: the profile, its files and its requests are gone", async ({ page }) => {
  const me = await someone("Χρήστος Φευγάτος");
  const made = await must(root.from("professionals").insert({
    user_id: me.uid, first_name: "Χρήστος", last_name: "Φευγάτος", phone: "2109999999", email: me.email, category_id: "plumber", tier: "trades",
    city: "Αθήνα", bio: "Βιογραφικό", status: "active", profile_complete: true, booking_enabled: true, booking_mode: "date", lat: 37.98, lng: 23.72,
  }).select("id, slug").single());
  await must(root.from("professional_services").insert({ professional_id: made.id, name_el: "Υπηρεσία", duration_minutes: 60, price: 10 }).select("id"));
  await must(root.from("business_pages").insert({ professional_id: made.id, business_name: "Φευγάτος ΕΠΕ", slug: `fevgatos-${Date.now()}` }).select("id"));
  const booking = await must(root.from("bookings").insert({ customer_id: await customerId("customer"), professional_id: made.id, customer_name: "Μαρία",
    booking_date: day(3), booking_mode: "date", status: "pending" }).select("id").single());
  for (const bucket of ["avatars", "portfolio", "business"])
    expect((await me.db.storage.from(bucket).upload(`${me.uid}/a.jpg`, DOT, { contentType: "image/jpeg" })).error, bucket).toBeNull();
  expect((await page.goto(`/professional/${made.slug}`))?.status()).toBe(200);

  await signIn(page, me.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/dashboard?tab=profile");
  await page.getByRole("button", { name: "Θέλω να τον διαγράψω" }).click();
  await page.getByRole("checkbox", { name: /Καταλαβαίνω/ }).check();
  await page.getByRole("button", { name: "Οριστική διαγραφή" }).click();
  await expect(page.getByRole("heading", { name: "Ο λογαριασμός σου διαγράφηκε" })).toBeVisible();

  expect(await bookingStatus(booking.id)).toBe("declined"); // so that the customer sees others
  expect((await page.goto(`/professional/${made.slug}`))?.status()).toBe(404);
  const left = JSON.stringify([await must(root.from("professionals").select("*").eq("id", made.id)),
    await must(root.from("business_pages").select("*").eq("professional_id", made.id)), await must(root.from("professional_services").select("*").eq("professional_id", made.id))]);
  for (const trace of ["Φευγάτος", me.email, "2109999999", "Βιογραφικό", "Υπηρεσία"]) expect(left, trace).not.toContain(trace);
  for (const bucket of ["avatars", "portfolio", "business"]) expect(await files(bucket, me.uid), bucket).toBe(0);
  // Not in what a visitor can read either
  expect(await must(visitor().from("professionals").select("id").eq("id", made.id))).toEqual([]);
});

test("Χ40 nobody deletes staff or somebody else, and a refusal changes nothing", async () => {
  expect((await visitor().rpc("delete_my_account")).error).not.toBeNull();
  const admin = await dbAs("admin");
  expect((await admin.rpc("delete_my_account")).error?.message).toBe("staff");
  expect((await root.auth.admin.getUserById(admin.uid)).data.user?.email).toBe("admin.kopias@trustia.test");
  // A folder belongs to one person
  const a = await someone("Ένας"), b = await someone("Άλλος");
  await a.db.storage.from("business").upload(`${a.uid}/a.jpg`, DOT, { contentType: "image/jpeg" });
  await b.db.storage.from("business").remove([`${a.uid}/a.jpg`]);
  expect(await files("business", a.uid)).toBe(1);
});

test("Χ41 a stopped professional cannot start again by deleting, and a deleted account can write nothing", async () => {
  const me = await someone("Σταματημένος");
  const mine = await must(root.from("professionals").insert({ user_id: me.uid, first_name: "Σταματημένος", last_name: "Χρήστης", phone: "2108888888",
    email: me.email, category_id: "plumber", tier: "trades", status: "banned" }).select("id").single());
  for (const status of ["banned", "inactive"]) {
    await must(root.from("professionals").update({ status }).eq("id", mine.id).select("id"));
    expect((await me.db.rpc("delete_my_account")).error?.message, status).toBe("stopped");
  }
  expect((await root.auth.admin.getUserById(me.uid)).data.user?.email).toBe(me.email);
  await must(root.from("professionals").update({ status: "active" }).eq("id", mine.id).select("id"));
  // The token from before the deletion is still in me.db
  const other = await pro("pro2");
  const review = { professional_id: other.id, rating: 1, text: "Μετά τη διαγραφή" };
  const customer = await must(root.from("customers").select("id").eq("user_id", me.uid).maybeSingle());
  expect((await me.db.rpc("delete_my_account")).error).toBeNull();
  expect((await me.db.from("reviews").insert({ ...review, customer_id: customer?.id })).error?.message).toBe("signed_out");
  expect((await me.db.from("bookings").insert({ professional_id: other.id, customer_id: customer?.id, booking_date: day(3), booking_mode: "date" })).error?.message).toBe("signed_out");
  await me.db.from("customers").update({ display_name: "Ξανά εδώ" }).eq("user_id", me.uid);
  expect(JSON.stringify(await must(root.from("customers").select("*").eq("user_id", me.uid)))).not.toContain("Ξανά εδώ");
  expect((await me.db.rpc("reveal_phone", { p_professional_id: other.id })).data?.phone).toBeUndefined();
  expect((await me.db.storage.from("avatars").upload(`${me.uid}/b.jpg`, DOT, { contentType: "image/jpeg" })).error).not.toBeNull();
});

test("Ε22 deleting and registering again continues the free period, it does not start another", async () => {
  const trial = async (userId: string, email: string) => {
    const made = await must(root.from("professionals").insert({ user_id: userId, first_name: "Ξανά", last_name: "Εδώ", phone: `21${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      email, category_id: "plumber", tier: "trades", status: "active" }).select("id").single());
    const year = new Date(Date.now() + 365 * 864e5).toISOString();
    return must(root.from("subscriptions").insert({ professional_id: made.id, tier: "trades", billing_plan: "annual", monthly_price: 1, total_amount: 12,
      payment_status: "pending", starts_at: new Date().toISOString(), ends_at: year, is_founding: true }).select("id, ends_at").single());
  };
  const me = await someone("Ξανά Εδώ");
  const first = await trial(me.uid, me.email);
  const left = new Date(Date.now() + 10 * 864e5).toISOString();
  await must(root.from("subscriptions").update({ ends_at: left }).eq("id", first.id).select("id"));
  expect((await me.db.rpc("delete_my_account")).error).toBeNull();
  expect((await must(root.from("subscriptions").select("is_founding").eq("id", first.id).single())).is_founding).toBe(false);
  // The same address, in other letters
  const again = await root.auth.admin.createUser({ email: me.email.toUpperCase(), password: PASSWORD, email_confirm: true });
  const second = await trial(again.data.user!.id, me.email);
  expect(Math.abs(Date.parse(second.ends_at) - Date.parse(left))).toBeLessThan(1000);
  // Somebody new gets the whole period
  const other = await someone("Πρώτη Φορά");
  expect(Date.parse((await trial(other.uid, other.email)).ends_at)).toBeGreaterThan(Date.now() + 360 * 864e5);
});
