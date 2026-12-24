// First reviews from old customers, and the one message after a phone number
// (migration 140). Everything is pressed at the width of a phone. With
// SHOTS=folder it also leaves pictures of the main steps there.
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect, root, must, cleanSlate, forgetDeletedReviews, dbAs, visitor, customerId, pro, makeBooking, day, signIn, PASSWORD, PEOPLE, type Person } from "./lib";
import { FIRST_REVIEW_WORDS } from "../../lib/first-reviews";
import { notificationEmail, stillTrue } from "../../supabase/functions/send-notification-emails/template";

const WINDOW = "Γράψε κριτική"; // the menu of a phone is a dialog too
const PHONE = { width: 375, height: 740 };
const shot = async (page: Page, name: string) => { 
  if (!process.env.SHOTS) return;
  await page.getByRole("button", { name: "Όχι", exact: true }).click({ timeout: 2500 }).catch(() => {}); // the question about offers
  await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) });
};
const setting = (key: string, value: number) => must(root.from("platform_settings").update({ value }).eq("key", key).select("key"));
const reviewOf = async (who: Person, whom: Person) =>
  must(root.from("reviews").select("*").eq("customer_id", await customerId(who)).eq("professional_id", (await pro(whom)).id).single()) as Promise<Record<string, unknown>>;
const stars = async (whom: Person) =>
  must(root.from("professionals").select("rating, review_count").eq("id", (await pro(whom)).id).single()) as Promise<{ rating: number; review_count: number }>;
const asked = async (who: Person) =>
  must(root.from("notifications").select("title, body, link").eq("user_id", (await dbAs(who)).uid).eq("kind", "phone_review")) as Promise<{ title: string; body: string; link: string }[]>;
const run = (hour = 12) => must(root.rpc("run_review_requests", { p_hour: hour }).then(({ error }) => ({ data: true, error })));
/** The person looked at the number so many days ago */
const looked = async (who: Person, professionalId: string, days: number) =>
  must(root.from("person_events").insert({ user_id: (await dbAs(who)).uid, type: "phone_revealed", professional_id: professionalId, created_at: new Date(Date.now() - days * 86_400_000).toISOString() }).select("id"));
/** A link straight from the database, as somebody without our pages would ask for it */
const ask = async (who: Person, email: string, yes: string = FIRST_REVIEW_WORDS.professional.id) => {
  const { data, error } = await (await dbAs(who)).rpc("ask_first_review", { p_email: email, p_note: "", p_yes: yes });
  return { id: data as string, said: error?.message ?? "ok" };
};

test.beforeEach(async () => {
  await cleanSlate();
  forgetDeletedReviews();
  await must(root.from("review_invitations").delete().not("id", "is", null).select("id"));
  await must(root.from("person_events").delete().in("type", ["phone_revealed", "review_asked"]).select("id"));
  await setting("first_review_links", 5); await setting("first_reviews_until", 10); await setting("phone_review_days", 3); await setting("many_reviews_day", 6);
});

test("Κ70 a new cleaner asks two old customers: each link opens only for its own person", async ({ as, page }) => {
  const anna = await as("pro3");
  await anna.setViewportSize(PHONE);
  await anna.goto("/dashboard?tab=reviews");
  const box = anna.getByRole("region", { name: "Οι πρώτες σου κριτικές" });
  await expect(box.getByText("Μένουν 5 από 5")).toBeVisible();
  const make = box.getByRole("button", { name: "Φτιάξε σύνδεσμο" });
  for (const [who, left] of [["customer", 4], ["customer2", 3]] as const) {
    await box.getByLabel("Email του πελάτη").fill(PEOPLE[who].email);
    await box.getByLabel(/^Όνομα/).fill(PEOPLE[who].name);
    if (left === 4) await shot(anna, "1-pro-form");
    await make.click();
    await expect(box.getByText(`Μένουν ${left} από 5`)).toBeVisible();
  }
  await box.getByRole("button", { name: "Αντιγραφή" }).scrollIntoViewIfNeeded();
  await shot(anna, "2-pro-link");
  // Her own email is refused in words
  await box.getByLabel("Email του πελάτη").fill(PEOPLE.pro3.email.toUpperCase());
  await make.click();
  await expect(box.getByText("Αυτό είναι το δικό σου email")).toBeVisible();

  const links = await must(root.from("review_invitations").select("code, for_email, declared_text, declared_at, note").eq("kind", "first")) as { code: string; for_email: string | null; declared_text: string; declared_at: string }[];
  const link = (who: Person) => links.find((l) => l.for_email === PEOPLE[who].email)!;
  expect(link("customer")).toMatchObject({ declared_text: FIRST_REVIEW_WORDS.professional.id });
  expect(Date.now() - Date.parse(link("customer").declared_at)).toBeLessThan(120_000);
  // We wrote to nobody
  expect(await must(root.from("notifications").select("id"))).toEqual([]);

  // Signed out: told which account to use, without the address itself
  await page.setViewportSize(PHONE);
  await page.goto(`/invite/${link("customer").code}`);
  await expect(page.getByText("Μπες με το email που έχει για σένα ο επαγγελματίας", { exact: false })).toBeVisible();
  expect(await page.content()).not.toContain(PEOPLE.customer.email);

  // The wrong person
  const petros = await as("customer2");
  await petros.setViewportSize(PHONE);
  await petros.goto(`/invite/${link("customer").code}`);
  await expect(petros.getByRole("heading", { name: "Ο σύνδεσμος είναι για άλλο email" })).toBeVisible();
  await expect(petros.getByRole("dialog", { name: WINDOW })).toHaveCount(0);

  // The right one: stars, a few words, send. Nothing to tick, no other question
  const maria = await as("customer");
  await maria.setViewportSize(PHONE);
  await maria.goto(`/invite/${link("customer").code}`);
  const dialog = maria.getByRole("dialog", { name: WINDOW });
  await dialog.getByRole("radio", { name: "4 αστέρια" }).click();
  await dialog.getByLabel(/Η κριτική σου/).fill("Καθάρισε το σπίτι πριν τη μετακόμιση, προσεκτική.");
  await expect(dialog.getByRole("group", { name: "Ήταν στην ώρα;" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await expect(dialog.getByText(FIRST_REVIEW_WORDS.customer.el)).toBeVisible();
  await dialog.getByRole("button", { name: "Δημοσίευση" }).scrollIntoViewIfNeeded();
  await shot(maria, "3-customer-writes");
  await dialog.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(maria.getByRole("dialog", { name: WINDOW })).toHaveCount(0);

  const saved = await reviewOf("customer", "pro3");
  expect(saved).toMatchObject({ type: "founding", weight: 1, rating: 4, declared_text: FIRST_REVIEW_WORDS.customer.id });
  expect(Date.now() - Date.parse(saved.declared_at as string)).toBeLessThan(120_000);
  expect(await stars("pro3")).toEqual({ rating: 4, review_count: 1 });
  // The address is gone, and the link too
  expect(await must(root.from("review_invitations").select("for_email, used_count").eq("code", link("customer").code).single())).toEqual({ for_email: null, used_count: 1 });

  // What everybody reads
  const slug = (await pro("pro3")).slug;
  await page.goto(`/professional/${slug}`);
  const badge = page.getByText("Από τους πρώτους πελάτες").first();
  await badge.click();
  await expect(page.getByText("Η δουλειά έγινε πριν το Trustia και δεν την ελέγξαμε.", { exact: false }).first()).toBeVisible();
  await badge.scrollIntoViewIfNeeded();
  await shot(page, "4-badge");
  await anna.reload();
  await expect(box.getByText("έγραψε κριτική")).toBeVisible();
});

test("Ζ30 the admin changes how many first reviews, and the professional sees it", async ({ as }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=settings");
  const row = admin.locator("div").filter({ hasText: "Πρώτες κριτικές από παλιούς πελάτες" }).filter({ has: admin.getByRole("button", { name: /Αποθήκευση/ }) }).last();
  await row.locator("input").first().fill("3");
  await row.getByRole("button", { name: /Αποθήκευση/ }).click();
  await expect.poll(async () => ((await must(root.from("platform_settings").select("value").eq("key", "first_review_links").single())) as { value: number }).value).toBe(3);

  for (const n of [1, 2]) expect((await ask("pro3", `palios${n}@trustia.test`)).said).toBe("ok");
  const third = await ask("pro3", "palios3@trustia.test");
  expect((await ask("pro3", "palios4@trustia.test")).said).toBe("first_limit");
  expect((await ask("pro3", "palios1@trustia.test")).said).toBe("already_asked");
  const anna = await as("pro3");
  await anna.setViewportSize(PHONE);
  await anna.goto("/dashboard?tab=reviews");
  const box = anna.getByRole("region", { name: "Οι πρώτες σου κριτικές" });
  await expect(box.getByText("έως 3", { exact: false })).toBeVisible();
  await expect(box.getByRole("button", { name: "Φτιάξε σύνδεσμο" })).toHaveCount(0);
  // One that nobody used gives its place back
  await box.getByRole("listitem").filter({ hasText: "palios3" }).getByRole("button", { name: "Στείλε τον σύνδεσμο" }).click();
  await box.getByRole("button", { name: "Ακύρωση συνδέσμου" }).click();
  await expect(box.getByText("Μένουν 1 από 3")).toBeVisible();
  expect(await must(root.from("review_invitations").select("for_email").eq("id", third.id).single())).toEqual({ for_email: null });
  // The rules page follows the setting
  await anna.goto("/reviews-policy");
  await expect(anna.getByText("έως 3 κριτικές", { exact: false })).toBeVisible();
});

test("Χ90 five first links at the same moment do not pass a limit of three", async () => {
  await setting("first_review_links", 3);
  const all = await Promise.all([1, 2, 3, 4, 5].map((n) => ask("pro3", `mazi${n}@trustia.test`)));
  expect(all.filter((a) => a.said === "ok")).toHaveLength(3);
});

test("Χ91 around the pages: no yes, somebody else's link, own email, invented kinds", async () => {
  expect((await ask("pro3", PEOPLE.customer.email, "")).said).toBe("say_yes");
  expect((await ask("pro3", ` ${PEOPLE.pro3.email.toUpperCase()} `)).said).toBe("own_email");
  // The same mailbox under another spelling is still her own, or the same customer
  expect((await ask("pro3", PEOPLE.pro3.email.replace("@", "+1@"))).said).toBe("own_email");
  expect((await ask("pro3", "maria.papa@gmail.com")).said).toBe("ok");
  expect((await ask("pro3", "mariapapa+trustia@gmail.com")).said).toBe("already_asked");
  expect((await ask("pro3", "oxi-email")).said).toBe("bad_email");
  expect((await ask("customer", "allos@trustia.test")).said).toBe("not_yours");
  expect((await visitor().rpc("ask_first_review", { p_email: "a@b.gr", p_note: "", p_yes: "x" })).error).not.toBeNull();

  const { id } = await ask("pro3", PEOPLE.customer.email);
  const pid = (await pro("pro3")).id;
  const write = async (who: Person, extra: Record<string, unknown>) => {
    const { error } = await (await dbAs(who)).from("reviews").insert({ professional_id: pid, customer_id: await customerId(who), rating: 5, type: "founding", weight: 2, ...extra });
    return error?.message ?? "ok";
  };
  const yes = { declared_text: FIRST_REVIEW_WORDS.customer.id };
  expect(await write("customer2", { invitation_id: id, ...yes })).toBe("other_email");
  expect(await write("customer", { invitation_id: id })).toBe("say_yes");
  // Without a link there is nothing behind it, whatever the browser calls it
  expect(await write("customer2", yes)).toBe("need_contact");
  // A link made directly in the table is a normal one, and names nobody
  const anna = await dbAs("pro3");
  await must(anna.from("review_invitations").insert({ professional_id: pid, code: "Direct1234567", kind: "first", for_email: PEOPLE.customer.email }).select("id"));
  expect(await must(root.from("review_invitations").select("kind, for_email").eq("code", "Direct1234567").single())).toEqual({ kind: "normal", for_email: null });
  // Nobody else reads for whom a link is, nor who agreed to what
  expect((await (await dbAs("customer2")).from("review_invitations").select("for_email")).data ?? []).toEqual([]);
  expect((await visitor().from("reviews").select("declared_at")).error).not.toBeNull();
  expect((await visitor().rpc("run_review_requests")).error).not.toBeNull();
  expect((await anna.rpc("run_review_requests")).error).not.toBeNull();
});

test("Χ92 an account whose email is not confirmed cannot use the link", async () => {
  const { id } = await ask("pro3", PEOPLE.newcomer.email);
  const giorgos = await dbAs("newcomer");
  expect((await giorgos.rpc("invitation_state", { p_invitation_id: id })).data).toBe("first");
  const email = `akyrotos-${Date.now()}@trustia.test`; // the account stays: deleting it is another story
  const made = await root.auth.admin.createUser({ email, password: "Copy-only-2026!", email_confirm: false });
  expect(made.error).toBeNull();
  const other = await ask("pro3", email);
  expect((await giorgos.rpc("invitation_state", { p_invitation_id: other.id })).data).toBe("other_email");
  const { data } = await visitor().auth.signInWithPassword({ email, password: "Copy-only-2026!" });
  expect(data.session).toBeNull(); // no way in before the confirmation
});

test("Κ71 from ten reviews from bookings on, the first ones stay but no longer count", async ({ page }) => {
  const p = await pro("pro3");
  const add = async (type: string, rating: number, weight: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const c = await must(root.from("customers").insert({ display_name: `Πελάτης ${i}` }).select("id").single()) as { id: string };
      await must(root.from("reviews").insert({ professional_id: p.id, customer_id: c.id, rating, type, weight, status: "active", text: `${type} ${i}` }).select("id"));
    }
  };
  await add("founding", 5, 1, 2);
  await add("verified", 3, 2, 9);
  expect(await stars("pro3")).toEqual({ rating: 3.2, review_count: 11 }); // (10 + 54) / 20
  await add("verified", 3, 2, 1);
  expect(await stars("pro3")).toEqual({ rating: 3, review_count: 10 });
  await page.goto(`/professional/${p.slug}`);
  await expect(page.getByText("founding 1")).toBeVisible();
  await page.getByText("Από τους πρώτους πελάτες").first().click();
  await expect(page.getByText("Δεν μετράει πια στα αστέρια", { exact: false }).first()).toBeVisible();
  // The admin's number works at once
  await setting("first_reviews_until", 20);
  expect((await stars("pro3")).review_count).toBe(12);
  await setting("first_reviews_until", 0);
  expect((await stars("pro3")).review_count).toBe(10);
});

test("Κ72 a phone number, one message, a bad review, and a plumber who says he never came", async ({ as }) => {
  const nikosPro = await pro("pro");
  const petros = await as("customer2");
  await petros.setViewportSize(PHONE);
  await petros.goto(`/professional/${nikosPro.slug}`);
  await petros.getByRole("button", { name: "Τηλέφωνο", exact: true }).click();
  await expect(petros.getByText("Με στέλνει το Trustia!").last()).toBeVisible();
  const uid = (await dbAs("customer2")).uid;
  const events = () => must(root.from("person_events").select("id").eq("user_id", uid).eq("type", "phone_revealed"));
  await expect.poll(async () => (await events()).length).toBe(1);

  // Too early, and later not at night. Then once, however often the clock runs
  await run();
  expect(await asked("customer2")).toEqual([]);
  await must(root.from("person_events").update({ created_at: new Date(Date.now() - 3.1 * 86_400_000).toISOString() }).eq("user_id", uid).eq("type", "phone_revealed").select("id"));
  await run(3);
  expect(await asked("customer2")).toEqual([]);
  await run(); await run();
  const news = await asked("customer2");
  expect(news).toHaveLength(1);
  expect(news[0].title).toBe("Αν ήρθε, μπορείς να αφήσεις κριτική");
  expect(news[0].title + news[0].body).not.toMatch(/;|\?/); // never a question

  // From the message straight to the review
  await petros.goto(news[0].link);
  const dialog = petros.getByRole("dialog", { name: WINDOW });
  await dialog.getByRole("radio", { name: "1 αστέρι", exact: true }).click();
  await dialog.getByLabel(/Η κριτική σου/).fill("Ήρθε, πήρε 80 ευρώ και η βρύση στάζει ακόμα.");
  await dialog.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(petros.getByRole("dialog", { name: WINDOW })).toHaveCount(0);
  expect(await reviewOf("customer2", "pro")).toMatchObject({ type: "phone", weight: 1, rating: 1 });
  const badge = petros.getByText("Είδε το τηλέφωνο στο Trustia").first();
  await badge.click();
  await expect(petros.getByText("Αν έγινε δουλειά, δεν το ξέρουμε.", { exact: false }).first()).toBeVisible();

  // The plumber: answers in public, and reports
  const nikos = await as("pro");
  await nikos.setViewportSize(PHONE);
  await nikos.goto("/dashboard?tab=reviews");
  await nikos.getByRole("button", { name: "Απάντησε δημόσια" }).click();
  await nikos.locator("form textarea").fill("Δεν πήγα ποτέ σε αυτό το σπίτι.");
  await nikos.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(nikos.getByText("Η απάντησή σου φαίνεται στο προφίλ σου.")).toBeVisible();
  await nikos.getByRole("button", { name: "Αναφορά" }).click();
  await nikos.locator("[role=dialog][aria-modal=true]").getByText("Δεν έγινε ποτέ αυτή η δουλειά").click();
  await nikos.locator("[role=dialog][aria-modal=true]").getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect.poll(async () => (await must(root.from("reports").select("id"))).length).toBe(1);

  // Both sides stand on the profile, and staff see the same; nothing came down by itself
  await petros.goto(`/professional/${nikosPro.slug}`);
  await expect(petros.getByText("η βρύση στάζει ακόμα", { exact: false })).toBeVisible();
  await expect(petros.getByText("Δεν πήγα ποτέ σε αυτό το σπίτι.")).toBeVisible();
  await petros.getByText("η βρύση στάζει ακόμα", { exact: false }).scrollIntoViewIfNeeded();
  await shot(petros, "5-both-sides");
  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await expect(admin.getByText("η βρύση στάζει ακόμα", { exact: false })).toBeVisible();
  expect(await reviewOf("customer2", "pro")).toMatchObject({ status: "active", deleted_at: null });
});

test("Κ73 a booking that the professional denies: the customer still writes", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "confirmed", confirmed_at: new Date(Date.now() - 3 * 86_400_000).toISOString(), booking_date: day(-1) });
  const eleni = await as("pro2");
  await eleni.setViewportSize(PHONE);
  await eleni.goto(`/bookings/${b.id}`);
  await eleni.getByRole("button", { name: "Η δουλειά δεν έγινε" }).click();
  await eleni.getByRole("button", { name: "Άλλος λόγος" }).click();
  await expect.poll(async () => ((await must(root.from("bookings").select("professional_happened").eq("id", b.id).single())) as { professional_happened: boolean | null }).professional_happened).toBe(false);
  const maria = await as("customer");
  await maria.setViewportSize(PHONE);
  await maria.goto(`/bookings/${b.id}`);
  await maria.getByRole("button", { name: "Κι όμως, έγινε" }).click();
  await maria.getByRole("button", { name: "Γράψε κριτική" }).click();
  await maria.getByRole("radio", { name: "2 αστέρια" }).click();
  await maria.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("id"))).length).toBe(1);
  expect(await reviewOf("customer", "pro2")).toMatchObject({ type: "verified", rating: 2, status: "active", professional_disagrees: true });
  // Both sides are told on the profile, and nobody is judged
  await maria.goto(`/professional/${(await pro("pro2")).slug}`);
  await maria.getByText("ο επαγγελματίας λέει ότι δεν έγινε δουλειά").first().click();
  await expect(maria.getByText("δεν κρίνουμε ποιος έχει δίκιο", { exact: false }).first()).toBeVisible();
});

test("Κ74 trust is not for sale: no review without a booking, a link or an opened number", async ({ as }) => {
  const nikos = await pro("pro");
  await must(root.from("phone_reveal_limits").delete().eq("user_id", (await dbAs("customer2")).uid).select("user_id"));
  const petros = await as("customer2");
  await petros.setViewportSize(PHONE);
  await petros.goto(`/professional/${nikos.slug}`);
  await petros.getByRole("button", { name: "Γράψε κριτική", exact: true }).first().click();
  await expect(petros.getByText("Για να γράψεις κριτική, άνοιξε πρώτα εδώ", { exact: false })).toBeVisible();
  await expect(petros.getByRole("dialog", { name: WINDOW })).toHaveCount(0);
  await petros.getByText("Για να γράψεις κριτική, άνοιξε πρώτα εδώ", { exact: false }).scrollIntoViewIfNeeded();
  await shot(petros, "6-what-first");

  // Around the page: the database says the same, whatever the browser claims
  const c = await dbAs("customer2"), customer_id = await customerId("customer2");
  const write = async (extra: Record<string, unknown>) =>
    (await c.from("reviews").insert({ professional_id: nikos.id, customer_id, rating: 1, ...extra })).error?.message ?? "ok";
  for (const type of ["user", "phone", "verified", "invitation", "founding"]) expect(await write({ type, weight: 2 }), type).toBe("need_contact");
  const waiting = await makeBooking("customer2", "pro", { status: "pending", booking_date: day(3) });
  expect(await write({ booking_id: waiting.id })).toBe("need_contact"); // asked for, but nothing happened yet
  await must(root.from("bookings").delete().eq("id", waiting.id).select("id"));
  expect(await must(root.from("reviews").select("id"))).toEqual([]);

  // He opens the number, on the same page, and writes
  await petros.getByRole("button", { name: "Τηλέφωνο", exact: true }).click();
  await expect(petros.getByText("Με στέλνει το Trustia!").last()).toBeVisible();
  await expect.poll(async () => (await c.rpc("i_saw_phone", { p_professional_id: nikos.id })).data).toBe(true);
  await petros.getByRole("button", { name: "Γράψε κριτική", exact: true }).first().click();
  const dialog = petros.getByRole("dialog", { name: WINDOW });
  await dialog.getByRole("radio", { name: "2 αστέρια" }).click();
  await dialog.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await reviewOf("customer2", "pro")).toMatchObject({ type: "phone", weight: 1, rating: 2 });

  // One from a booking weighs twice as much: (2 + 2 × 5) / 3
  const job = await makeBooking("customer", "pro", { status: "completed" });
  await must((await dbAs("customer")).from("reviews").insert({ professional_id: nikos.id, customer_id: await customerId("customer"), booking_id: job.id, rating: 5 }).select("id"));
  expect(await stars("pro")).toEqual({ rating: 4, review_count: 2 });

  // A booking after the call: he changes his words, and the review now comes from a booking
  const later = await makeBooking("customer2", "pro", { status: "completed" });
  await must(c.from("reviews").update({ rating: 5 }).eq("customer_id", customer_id).select("id"));
  expect(await reviewOf("customer2", "pro")).toMatchObject({ type: "verified", weight: 2, booking_id: later.id });
});

test("Κ76 a month to correct a review, then once in six months, and deleting is no way around", async ({ page }) => {
  // A customer of its own: the wait after deleting lasts longer than one run
  const email = `diorthosi-${Date.now()}@example.com`, p = await pro("pro2");
  const { data } = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  await must(root.from("person_events").insert({ user_id: data.user!.id, type: "phone_revealed", professional_id: p.id }).select("id"));
  const { id: customer_id } = await must(root.from("customers").select("id").eq("user_id", data.user!.id).single()) as { id: string };
  const c = visitor();
  expect((await c.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  const mine = async () => (await must(root.from("reviews").select("id, rating, edited_at, created_at").eq("customer_id", customer_id)))[0] as { id: string; rating: number; edited_at: string | null } | undefined;
  await must(c.from("reviews").insert({ professional_id: p.id, customer_id, rating: 5, text: "Όλα καλά." }).select("id"));
  // Sent again without a change: nothing to tell
  await must(c.from("reviews").update({ text: "Όλα καλά." }).eq("customer_id", customer_id).select("id"));
  expect((await mine())!.edited_at).toBeNull();

  await page.setViewportSize(PHONE);
  await signIn(page, email, PASSWORD);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto(`/professional/${p.slug}`);
  await expect(page.getByText("διορθώθηκε", { exact: false })).toHaveCount(0);
  await expect(page.getByText(/Τη διορθώνεις όσες φορές θέλεις μέχρι \d+ \S+ 20\d\d\./)).toBeVisible();
  await page.getByRole("button", { name: "Επεξεργασία κριτικής" }).click();
  const dialog = page.getByRole("dialog", { name: "Επεξεργασία κριτικής" });
  await dialog.getByRole("radio", { name: "1 αστέρι" }).click();
  await dialog.getByRole("button", { name: /Αποθήκευσε την κριτική/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/· διορθώθηκε \d+ \S+ 20\d\d/)).toBeVisible();
  await page.getByText(/· διορθώθηκε/).scrollIntoViewIfNeeded();
  await shot(page, "7-corrected");

  // 31 days later: locked on the page and in the database, whatever date the browser sends
  await must(root.from("reviews").update({ created_at: new Date(Date.now() - 31 * 864e5).toISOString() }).eq("customer_id", customer_id).select("id"));
  expect((await c.from("reviews").update({ rating: 5, created_at: new Date().toISOString() }).eq("customer_id", customer_id)).error?.message).toBe("review_locked");
  await page.reload();
  await expect(page.getByText(/Μπορείς να αλλάξεις την κριτική σου από \d+ \S+ 20\d\d\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Επεξεργασία κριτικής" })).toHaveCount(0);

  // Deleting: asked once, can be left, and then the page says from when a new one
  await page.getByRole("button", { name: "Διαγραφή κριτικής" }).click();
  await page.getByRole("button", { name: "Όχι, κράτα την" }).click();
  expect((await mine())!.rating).toBe(1);
  await page.getByRole("button", { name: "Διαγραφή κριτικής" }).click();
  await page.getByRole("button", { name: "Ναι, σβήσε την" }).click();
  await expect(page.getByText(/Έσβησες την κριτική σου\. Νέα μπορείς να γράψεις από \d+ \S+ 20\d\d\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Γράψε κριτική" })).toHaveCount(0);
  expect(await mine()).toBeUndefined();
  expect((await c.from("reviews").insert({ professional_id: p.id, customer_id, rating: 5 })).error?.message).toBe("wait_after_delete");
  // Somebody else is not touched by it
  expect((await (await dbAs("customer")).rpc("my_review_until", { p_professional_id: p.id })).data).toBeNull();
  await root.auth.admin.deleteUser(data.user!.id);
});

test("Κ77 one of three: an accepted booking for a day, or for an hour, once it has passed", async ({ as }) => {
  const p = await pro("pro"), c = await dbAs("customer"), customer_id = await customerId("customer");
  const write = async (extra: Record<string, unknown> = {}) => {
    const { error } = await c.from("reviews").insert({ professional_id: p.id, customer_id, rating: 4, ...extra });
    const type = error ? error.message : (await reviewOf("customer", "pro")).type;
    await must(root.from("reviews").delete().eq("customer_id", customer_id).select("id"));
    return type;
  };
  const clock = (minutes: number) => new Date(Date.now() + minutes * 60_000).toLocaleString("sv-SE", { timeZone: "Europe/Athens" }).split(" ");
  const [today] = clock(0), [dayBefore, before] = clock(-5), [dayAfter, after] = clock(5);
  const cases: [string, Record<string, unknown>, string][] = [
    ["asked, not accepted, long past", { status: "pending", booking_date: day(-3) }, "need_contact"],
    ["declined",                        { status: "declined", booking_date: day(-3) }, "need_contact"],
    ["cancelled",                       { status: "cancelled", booking_date: day(-3) }, "need_contact"],
    ["accepted, tomorrow",              { status: "confirmed", booking_date: day(1) }, "need_contact"],
    ["accepted, today without an hour", { status: "confirmed", booking_date: today }, "need_contact"],
    ["today, only the customer says it was done", { status: "completed", booking_date: today, customer_happened: true }, "need_contact"],
    ["today, the professional says it was done",  { status: "completed", booking_date: today, professional_happened: true }, "verified"],
    ["accepted, yesterday",             { status: "confirmed", booking_date: day(-1) }, "verified"],
    ["accepted, the hour is to come",   { status: "confirmed", booking_date: dayAfter, start_time: after, booking_mode: "full" }, "need_contact"],
    ["accepted, the hour has come",     { status: "confirmed", booking_date: dayBefore, start_time: before, booking_mode: "full" }, "verified"],
    ["passed, denied by the professional", { status: "no_show", booking_date: day(-1), professional_happened: false }, "verified"],
  ];
  for (const [name, extra, expected] of cases) {
    const b = await makeBooking("customer", "pro", extra);
    expect(await write(), name).toBe(expected);
    expect(await write({ booking_id: b.id }), `${name}, with its id`).toBe(expected);
    await must(root.from("bookings").delete().eq("id", b.id).select("id"));
  }
  // Somebody else's booking, and an ordinary invitation from the time before
  const theirs = await makeBooking("customer2", "pro", { status: "completed", booking_date: day(-2) });
  expect(await write({ booking_id: theirs.id })).toBe("need_contact");
  const old = await must(root.from("review_invitations").insert({ professional_id: p.id, code: `Old${Date.now()}` }).select("id, code").single()) as { id: string; code: string };
  expect(await write({ invitation_id: old.id })).toBe("need_contact");

  // The same on the page: the old link opens the profile and says what to do first
  const maria = await as("customer");
  await maria.setViewportSize(PHONE);
  await maria.goto(`/invite/${old.code}`);
  await expect(maria.getByText("Για να γράψεις κριτική, άνοιξε πρώτα εδώ", { exact: false })).toBeVisible();
  await expect(maria.getByRole("dialog", { name: WINDOW })).toHaveCount(0);
  await expect(maria.getByText("Εμείς δίνουμε την τεχνολογία.", { exact: false })).toHaveCount(1);
  // The professional denies the job: she still writes, from the page of the appointment
  const denied = await makeBooking("customer", "pro", { status: "no_show", booking_date: day(-1), professional_happened: false });
  await maria.goto(`/bookings/${denied.id}`);
  await maria.getByRole("button", { name: "Γράψε κριτική" }).click();
  const dialog = maria.getByRole("dialog", { name: WINDOW });
  await dialog.getByRole("radio", { name: "2 αστέρια" }).click();
  await dialog.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await reviewOf("customer", "pro")).toMatchObject({ type: "verified", weight: 2, professional_disagrees: true });
});

test("Κ75 many reviews in one day: staff find one report, and nothing is hidden", async ({ as }) => {
  await setting("many_reviews_day", 4);
  const p = await pro("pro3");
  const add = async (n: number) => {
    const c = await must(root.from("customers").insert({ display_name: `Φίλος ${n}` }).select("id").single()) as { id: string };
    await must(root.from("reviews").insert({ professional_id: p.id, customer_id: c.id, rating: 5, type: "invitation", weight: 1, status: "active" }).select("id"));
  };
  const reports = () => must(root.from("reports").select("details, reporter_id").eq("reason", "many_reviews")) as Promise<{ details: string; reporter_id: string | null }[]>;
  for (const n of [1, 2, 3]) await add(n);
  expect(await reports()).toEqual([]);
  await Promise.all([4, 5, 6].map(add));
  const all = await reports();
  expect(all).toHaveLength(1);
  expect(all[0].reporter_id).toBeNull();
  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await expect(admin.getByText("Πολλές κριτικές μαζί")).toBeVisible();
  await expect(admin.getByText("4 κριτικές σε 24 ώρες", { exact: false })).toBeVisible();
  expect((await stars("pro3")).review_count).toBe(6);
  // Settled by staff: not again on the same day. Switched off: never
  await must(root.from("reports").update({ status: "dismissed" }).eq("reason", "many_reviews").select("id"));
  await add(7);
  expect(await reports()).toHaveLength(1);
  await must(root.from("reports").delete().eq("reason", "many_reviews").select("id"));
  await setting("many_reviews_day", 0);
  await add(8);
  expect(await reports()).toEqual([]);
});

test("Χ93 five plumbers, a colleague, a booking, a review: who gets the message and who does not", async () => {
  const nikos = await pro("pro");
  const more = await must(root.from("professionals").insert([1, 2].map((n) => ({
    first_name: "Άλλος", last_name: `Υδραυλικός${n}`, phone: "2100000009", email: `allos${n}@trustia.invalid`, category_id: "plumber", tier: "trades", status: "active",
  }))).select("id, slug")) as { id: string; slug: string }[];
  try {
    // Three plumbers and a cleaner: one message per trade, about the last one
    await looked("customer", nikos.id, 6); await looked("customer", more[0].id, 5); await looked("customer", more[1].id, 4);
    await looked("customer", (await pro("pro3")).id, 4);
    // Ελένη is an electrician: a plumber's number is a customer's question to her
    await looked("pro2", nikos.id, 4);
    // Πέτρος has a booking with him; Γιώργος looked too long ago
    await looked("customer2", nikos.id, 4); await makeBooking("customer2", "pro", { status: "confirmed", booking_date: day(2) });
    await looked("newcomer", nikos.id, 20);
    await run(); await run();
    expect((await asked("customer")).map((n) => n.link).sort()).toEqual([`/professional/${more[1].slug}?review=1`, `/professional/${(await pro("pro3")).slug}?review=1`].sort());
    expect(await asked("pro2")).toHaveLength(1);
    expect(await asked("customer2")).toEqual([]);
    expect(await asked("newcomer")).toEqual([]);

    // Νίκος looks at a competitor: no message, and no review without a booking or a link
    await looked("pro", more[0].id, 4);
    await run();
    expect(await asked("pro")).toEqual([]);
    const { error } = await (await dbAs("pro")).from("reviews").insert({ professional_id: more[0].id, customer_id: await customerId("pro"), rating: 1, type: "phone" });
    expect(error?.message).toBe("need_contact");

    // Switched off by the admin
    await must(root.from("person_events").delete().eq("type", "review_asked").select("id"));
    await must(root.from("notifications").delete().eq("kind", "phone_review").select("id"));
    await setting("phone_review_days", 0);
    await run();
    expect(await asked("customer")).toEqual([]);
  } finally {
    await must(root.from("reviews").delete().in("professional_id", more.map((m) => m.id)).select("id"));
    await must(root.from("person_events").delete().in("professional_id", more.map((m) => m.id)).select("id"));
    await must(root.from("professionals").delete().in("id", more.map((m) => m.id)).select("id"));
  }
});

test("Χ95 the phone badge needs a number that was really opened", async () => {
  const c = await dbAs("customer2"), nikos = await pro("pro");
  await must(root.from("phone_reveal_limits").delete().eq("user_id", c.uid).select("user_id"));
  const looks = () => must(root.from("person_events").select("id").eq("user_id", c.uid).eq("type", "phone_revealed"));
  // Saying so is not enough
  expect((await c.rpc("increment_phone_reveal", { prof_id: nikos.id })).error).toBeNull();
  expect(await looks()).toEqual([]);
  expect((await c.rpc("i_saw_phone", { p_professional_id: nikos.id })).data).toBe(false);
  // Opening it is
  expect((await c.rpc("reveal_phone", { p_professional_id: nikos.id })).data?.phone).toBeTruthy();
  await c.rpc("increment_phone_reveal", { prof_id: nikos.id });
  expect(await looks()).toHaveLength(1);
  expect((await c.rpc("i_saw_phone", { p_professional_id: nikos.id })).data).toBe(true);
});

test("Χ94 the two lines are the same sentences here and in the database; the email has words", async () => {
  for (const line of Object.values(FIRST_REVIEW_WORDS))
    expect(await must(root.from("consent_texts").select("text_el, text_en").eq("id", line.id).single())).toEqual({ text_el: line.el, text_en: line.en });
  // The address of an ended link does not stay
  const { id } = await ask("pro3", "palios@trustia.test");
  await must(root.from("review_invitations").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id).select("id"));
  await run(3);
  expect(await must(root.from("review_invitations").select("for_email").eq("id", id).single())).toEqual({ for_email: null });

  const row = { title: "Αν ήρθε, μπορείς να αφήσεις κριτική", body: "Είδες το τηλέφωνο: Νίκος Υδραυλικός.", link: "/professional/nikos?review=1", kind: "phone_review" };
  expect(stillTrue(row.kind, null)).toBe(true);
  const mail = notificationEmail(row, false, { site: "https://www.trustia.gr", demo: false });
  expect(mail.subject).toContain(row.title);
  expect(mail.html).toContain("Γράψε κριτική");
  expect(mail.html).toContain("/professional/nikos?review=1");
});
