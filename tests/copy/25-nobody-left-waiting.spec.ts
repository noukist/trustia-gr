// Cases where one side used to hear nothing (migration 131): a ban, a
// holiday over a booked day, a proposed hour, a disagreement, a late
// evening request, an address that takes no email, an unanswered question
import { test, expect, cleanSlate, day, dbAs, makeBooking, must, pro, root } from "./lib";
import { mayBeSeenTooLate } from "../../lib/bookings";

test.beforeEach(cleanSlate);

const kinds = async (booking_id: string) =>
  (await must(root.from("notifications").select("kind, user_id, title").eq("booking_id", booking_id))) as { kind: string; user_id: string; title: string }[];
const statusOf = async (id: string) => (await must(root.from("bookings").select("status, cancelled_by").eq("id", id).single())) as { status: string; cancelled_by: string | null };
const activate = async (id: string) => must(root.from("professionals").update({ status: "active" }).eq("id", id).select("id"));

test("Σ1 a ban shows the coming jobs first; cancelling them tells every customer and the professional", async ({ as }) => {
  const { id, user_id, slug } = await pro("pro2") as { id: string; user_id?: string; slug: string };
  const booked = await makeBooking("customer", "pro2", { status: "confirmed" });
  const asked  = await makeBooking("customer2", "pro2");
  try {
    const page = await as("admin");
    await page.goto("/admin?tab=professionals");
    const row = page.locator("tr").filter({ has: page.locator(`a[href$="/professional/${slug}"]`) });
    await row.getByRole("button", { name: /^Αποκλεισμός: / }).click();
    const box = row.getByRole("group", { name: /^Αποκλεισμός: Ελένη/ });
    await expect(box).toContainText("1 κλεισμένο ραντεβού");
    await expect(box).toContainText("1 αίτημα που περιμένει κλείνει");
    expect((await statusOf(booked.id)).status, "looking changes nothing").toBe("confirmed");
    await box.getByLabel("Αιτία").selectOption("false_info");
    await box.getByRole("button", { name: "Απόκλεισε και ακύρωσέ τα" }).click();
    await expect(row.getByRole("button", { name: /^Ενεργοποίηση: / })).toBeVisible();

    expect(await statusOf(booked.id)).toEqual({ status: "cancelled", cancelled_by: "admin" });
    expect((await statusOf(asked.id)).status).toBe("declined");
    expect((await kinds(booked.id)).map((n) => n.kind)).toContain("cancelled_by_trustia");
    expect((await kinds(asked.id)).map((n) => n.kind)).toContain("declined");
    const owner = user_id ?? (await must(root.from("professionals").select("user_id").eq("id", id).single())).user_id;
    const own = await must(root.from("notifications").select("body").eq("user_id", owner).eq("kind", "jobs_cancelled"));
    expect(own).toHaveLength(1);

    const customer = await as("customer");
    await customer.goto(`/bookings/${booked.id}`);
    await expect(customer.getByRole("heading", { name: "Το ραντεβού ακυρώθηκε" })).toBeVisible();
    await expect(customer.locator("main")).not.toContainText(/αποκλε/i);
  } finally { await activate(id); }
});

test("Σ2 a ban may leave the booked jobs, and only the right staff may look or decide", async () => {
  const { id } = await pro("pro2");
  const booked = await makeBooking("customer", "pro2", { status: "confirmed" });
  for (const who of ["customer", "pro", "pro2"] as const) {
    expect((await (await dbAs(who)).rpc("staff_coming_jobs", { p_professional_id: id })).error?.message, who).toBe("not_allowed");
    expect((await (await dbAs(who)).rpc("staff_set_professional_status", { p_professional_id: id, p_status: "banned", p_cancel_jobs: true })).error?.message, who).toBe("not_allowed");
  }
  try {
    // Two arguments, as the site before this change calls it
    await must((await dbAs("admin")).rpc("staff_set_professional_status", { p_professional_id: id, p_status: "banned", p_reason: "false_info" }).then((r) => ({ data: true, error: r.error })));
    expect((await statusOf(booked.id)).status).toBe("confirmed");
  } finally { await activate(id); }
});

test("Σ3 a proposed hour is held until the answer, and free again after a no", async () => {
  const boss = await dbAs("pro");
  const b = await makeBooking("customer", "pro", { booking_mode: "full", start_time: "10:00", end_time: "11:00" });
  const other = await makeBooking("customer2", "pro", { booking_mode: "full", start_time: "13:00", end_time: "14:00", booking_date: day(5) });
  expect((await boss.rpc("propose_time", { p_booking_id: b.id, p_date: day(5), p_start: "15:00" })).error).toBeNull();
  const { id } = await pro("pro");
  const busy = async () => ((await must(boss.rpc("busy_times", { p_professional_id: id, p_date: day(5) }))) as { start_time: string }[]).map((t) => t.start_time.slice(0, 5)).sort();
  expect(await busy()).toEqual(["13:00", "15:00"]);
  // Somebody else can neither ask for it nor move there
  expect((await (await dbAs("customer2")).rpc("propose_time", { p_booking_id: other.id, p_date: day(5), p_start: "15:30" })).error?.message).toBe("slot_taken");
  const { id: customer_id } = await must(root.from("customers").select("id").eq("user_id", (await dbAs("customer2")).uid).single());
  expect((await root.from("bookings").insert({ customer_id, professional_id: id, booking_date: day(5), start_time: "14:30", end_time: "15:30", booking_mode: "full", status: "pending" })).error?.message).toContain("slot_taken");
  // The one it was offered to can say yes
  expect((await (await dbAs("customer")).rpc("answer_time", { p_booking_id: b.id, p_yes: true, p_date: day(5), p_start: "15:00" })).error).toBeNull();
  expect((await statusOf(b.id)).status).toBe("confirmed");
  // Proposed again and refused: the hour is free
  expect((await boss.rpc("propose_time", { p_booking_id: b.id, p_date: day(5), p_start: "16:00" })).error).toBeNull();
  expect(await busy()).toEqual(["13:00", "15:00", "16:00"]);
  expect((await (await dbAs("customer")).rpc("answer_time", { p_booking_id: b.id, p_yes: false, p_date: day(5), p_start: "16:00" })).error).toBeNull();
  expect(await busy()).toEqual(["13:00", "15:00"]);
});

test("Σ4 they disagree: the other side hears it, nobody judges, and only a habit reaches staff", async ({ as }) => {
  const [customer, boss] = [await dbAs("customer"), await dbAs("pro2")];
  const say = (db: typeof customer, id: string, what: string) => db.rpc("booking_action", { p_booking_id: id, p_action: what });
  const cases = async () => (await must(root.from("reports").select("details").eq("reason", "did_it_happen"))) as { details: string }[];
  // The professional says no, the customer says yes
  const a = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-1) });
  expect((await say(boss, a.id, "not_happened")).error).toBeNull();
  expect((await kinds(a.id)).filter((n) => n.kind === "disagreement")).toHaveLength(0);
  expect((await say(customer, a.id, "happened")).error).toBeNull();
  expect((await kinds(a.id)).filter((n) => n.kind === "disagreement")).toEqual([{ kind: "disagreement", user_id: boss.uid, title: "Ο πελάτης λέει ότι η δουλειά έγινε" }]);
  // The customer says no, the professional says yes
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-2) });
  expect((await say(customer, b.id, "not_happened")).error).toBeNull();
  expect((await say(boss, b.id, "happened")).error).toBeNull();
  expect((await kinds(b.id)).filter((n) => n.kind === "disagreement").map((n) => n.user_id)).toEqual([customer.uid]);
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByText("το Trustia δεν κρίνει ποιος έχει δίκιο")).toBeVisible();
  expect(await cases(), "the same two people, twice: no case").toHaveLength(0);

  // The customer disagrees with three different professionals: one case, not one each
  for (const who of ["pro", "pro3"] as const) {
    const c = await makeBooking("customer", who, { status: "confirmed", booking_date: day(-3) });
    expect((await say(customer, c.id, "not_happened")).error).toBeNull();
    expect((await say(await dbAs(who), c.id, "happened")).error).toBeNull();
  }
  expect(await cases()).toEqual([{ details: "Ο πελάτης διαφώνησε με 3 επαγγελματίες σε 90 μέρες" }]);
});

test("Σ5 a holiday over booked days lists them, each with its link", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(4) });
  await makeBooking("customer2", "pro2", { booking_date: day(20) });
  const page = await as("pro2");
  await page.goto("/dashboard?tab=profile");
  const note = page.getByText("Έχεις ήδη πελάτες αυτές τις μέρες");
  // Again if the form was not awake yet: what is typed before that is lost
  await expect(async () => {
    await page.locator("#vacation_start").fill(day(2));
    await page.locator("#vacation_end").fill(day(6));
    await expect(note).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(page.locator(`a[href$="/bookings/${b.id}"]`)).toHaveCount(1);
  await page.locator("#vacation_start").fill(day(5));
  await expect(note).toBeHidden();
});

test("Σ6 late in the evening the form says to call too, by day it does not", async ({ as }) => {
  const at = (time: string) => ({ date: "2026-12-24", day: 4, time });
  expect(mayBeSeenTooLate("2026-12-25", "09:00", at("23:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("2026-12-25", null, at("21:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("2026-12-24", "23:30", at("22:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("2026-12-24", "09:00", at("02:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("2026-12-25", "12:00", at("23:00:00"))).toBe(false);
  expect(mayBeSeenTooLate("2026-12-26", null, at("23:00:00"))).toBe(false);
  expect(mayBeSeenTooLate("2026-12-25", "09:00", at("20:59:00"))).toBe(false);

  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await expect(page.locator("#booking-date")).toBeVisible(); // the sign-in was read with the real clock
  await page.clock.setFixedTime(new Date(`${day(0)}T20:30:00Z`)); // 22:30 or 23:30 in Greece
  await page.locator("#booking-date").fill(day(1));
  await expect(page.getByText("Είναι αργά και το αίτημα")).toBeVisible();
  await page.locator("#booking-date").fill(day(3));
  await expect(page.getByText("Είναι αργά και το αίτημα")).toBeHidden();
});

test("Σ7 an address that refuses our emails gets a warning on the site, until one arrives", async ({ as }) => {
  const { uid } = await dbAs("pro2");
  const add = (email_status: string, minutes: number) => must(root.from("notifications").insert({
    user_id: uid, title: "Δοκιμή", body: "Δοκιμή", channel: "inbox", email_status, created_at: new Date(Date.now() - minutes * 60_000).toISOString(),
  }).select("id"));
  await add("failed", 10);
  const page = await as("pro2");
  await page.goto("/dashboard");
  await expect(page.getByText("Τα email μας δεν φτάνουν στο")).toBeVisible();
  await add("sent", 1);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Τα email μας δεν φτάνουν στο")).toHaveCount(0);
});

test("Σ8 a job nobody spoke about looks past after a week, and can still be answered", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-9) });
  const page = await as("customer");
  await page.goto("/my-bookings");
  await expect(page.getByText("Πέρασε, δεν ξέρουμε αν έγινε")).toBeVisible();
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByText("Το ραντεβού πέρασε")).toBeVisible();
  await expect(page.getByText("Έγινε η δουλειά;")).toHaveCount(0);
  // One press: notes that it was done and opens the review
  await page.getByRole("button", { name: "Γράψε κριτική" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(async () => (await must(root.from("bookings").select("status").eq("id", b.id).single()) as { status: string }).status).toBe("completed");
});

test("Χ95 a professional never ends up without a status", async () => {
  const { id } = await pro("pro2"), admin = await dbAs("admin");
  for (const p_status of [null, "", "gone"])
    expect((await admin.rpc("staff_set_professional_status", { p_professional_id: id, p_status })).error?.message, String(p_status)).toBe("unknown_status");
  expect((await must(root.from("professionals").select("status").eq("id", id).single())).status).toBe("active");
});

test("Σ9 a review goes through when the professional says there was no job, and says so", async ({ as }) => {
  const customer = await dbAs("customer"), boss = await dbAs("pro2");
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-1) }) as unknown as { id: string; customer_id: string; professional_id: string };
  expect((await boss.rpc("booking_action", { p_booking_id: b.id, p_action: "not_happened" })).error).toBeNull();
  expect((await customer.rpc("booking_action", { p_booking_id: b.id, p_action: "happened" })).error).toBeNull();
  // The browser cannot hide it
  expect((await customer.from("reviews").insert({ customer_id: b.customer_id, professional_id: b.professional_id, booking_id: b.id,
    type: "verified", weight: 2, rating: 2, text: "Ήρθε με δύο ώρες καθυστέρηση.", professional_disagrees: false })).error).toBeNull();
  await customer.from("reviews").update({ professional_disagrees: false }).eq("booking_id", b.id);
  expect(await must(root.from("reviews").select("professional_disagrees").eq("booking_id", b.id))).toEqual([{ professional_disagrees: true }]);
  const { slug } = await must(root.from("professionals").select("slug").eq("id", b.professional_id).single()) as { slug: string };
  const page = await as("customer");
  await page.goto(`/professional/${slug}`);
  await expect(page.getByText("ο επαγγελματίας λέει ότι δεν έγινε δουλειά").first()).toBeVisible();
});
