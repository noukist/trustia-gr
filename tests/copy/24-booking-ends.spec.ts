// How a booking ends when something goes wrong, and what the emails say
// about it (migration 130, the function send-notification-emails)
import { test, expect, cleanSlate, day, dbAs, makeBooking, must, pro, root, PASSWORD } from "./lib";
import { notificationEmail, stillTrue, type Details } from "../../supabase/functions/send-notification-emails/template";

test.beforeEach(cleanSlate);

test("Ρ1 a request for in half an hour closes when its hour comes, not later", async () => {
  const soon = new Date(Date.now() + 30 * 60_000);
  const [date, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Athens", dateStyle: "short", timeStyle: "short" }).format(soon).split(" ");
  const b = await makeBooking("customer", "pro", { booking_date: date, start_time: time, booking_mode: "full" });
  const { response_deadline } = await must(root.from("bookings").select("response_deadline").eq("id", b.id).single());
  expect(Date.parse(response_deadline)).toBeLessThanOrEqual(soon.getTime());
  expect(Date.parse(response_deadline)).toBeGreaterThan(Date.now());
  // Far away it is still a day
  const later = await makeBooking("customer", "pro2");
  const far = await must(root.from("bookings").select("response_deadline").eq("id", later.id).single());
  expect(Date.parse(far.response_deadline) - Date.now()).toBeGreaterThan(23 * 3_600_000);
});

test("Ρ2 a banned professional cannot accept a request or propose a time", async () => {
  const b = await makeBooking("customer", "pro2");
  const { id } = await pro("pro2");
  const boss = await dbAs("pro2");
  await must(root.from("professionals").update({ status: "banned" }).eq("id", id).select("id"));
  try {
    expect((await boss.rpc("booking_action", { p_booking_id: b.id, p_action: "accept" })).error?.message).toBe("not_yours");
    expect((await boss.rpc("answer_time", { p_booking_id: b.id, p_yes: true, p_date: day(3) })).error?.message).toBe("not_yours");
    expect((await boss.rpc("propose_time", { p_booking_id: b.id, p_date: day(5) })).error?.message).toBe("not_yours");
    // Saying no stays possible: it helps the customer
    expect((await boss.rpc("booking_action", { p_booking_id: b.id, p_action: "decline" })).error).toBeNull();
  } finally {
    await must(root.from("professionals").update({ status: "active" }).eq("id", id).select("id"));
  }
});

test("Ρ3 the professional deletes the account: their customer is still offered others nearby", async () => {
  const email = `fevgei.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const like = await must(root.from("professionals").select("category_id, city").eq("id", (await pro("pro")).id).single());
  const { tier } = await must(root.from("categories").select("tier").eq("id", like.category_id).single());
  const gone = await must(root.from("professionals").insert({
    user_id: made.data.user!.id, first_name: "Φεύγει", last_name: "Σύντομα", phone: "2100000008", email, category_id: like.category_id, tier,
    city: like.city, bio: "Δοκιμή", status: "active", profile_complete: true, booking_enabled: true, booking_mode: "date", lat: 37.98, lng: 23.72,
  }).select("id").single());
  const { id: customer_id } = await must(root.from("customers").select("id").eq("user_id", (await dbAs("customer")).uid).single());
  const b = await must(root.from("bookings").insert({ customer_id, professional_id: gone.id, booking_date: day(3), booking_mode: "date", status: "pending" }).select("id").single());

  const { createClient } = await import("@supabase/supabase-js");
  const { API, KEY } = await import("./lib");
  const db = createClient(API, KEY, { auth: { persistSession: false } });
  await db.auth.signInWithPassword({ email, password: PASSWORD });
  expect((await db.rpc("delete_my_account")).error).toBeNull();

  const others = await must((await dbAs("customer")).rpc("similar_professionals", { p_booking_id: b.id }));
  expect((others as { city: string }[]).map((o) => o.city)).toContain(like.city);
});

const at = { site: "https://www.trustia.gr", demo: true };
const about = (details: Details, kind: string, en = false) =>
  notificationEmail({ title: "τίτλος", body: "κείμενο", link: "/bookings/1", kind, details: { person: "Μαρία", date: "2027-01-14", time: "10:00", ...details } }, en, at);

test("Ρ4 the emails say until when to answer, why it is off, and whether it was an appointment", () => {
  const answerBy = "2027-01-12T08:00:00Z"; // 10:00 in Greece
  for (const kind of ["requested", "answer_reminder"]) {
    expect(about({ answerBy }, kind).text).toMatch(/Απάντηση: έως Τρίτη 12 Ιανουαρίου, 10:00/);
    expect(about({ answerBy }, kind, true).text).toMatch(/Answer: by Tuesday,? 12 January, 10:00/);
  }
  expect(about({ answerBy }, "confirmed").text).not.toContain("έως");
  expect(about({ reason: "busy" }, "declined").text).not.toContain("Λόγος"); // its own sentence says it (migration 116)
  expect(about({ reason: "urgent" }, "cancelled_by_professional", true).text).toContain("Reason: Something came up");
  expect(about({ reason: null }, "declined").text).not.toContain("Λόγος");
  expect(about({ wasAccepted: false }, "cancelled_by_customer").subject).toBe("Ο πελάτης πήρε πίσω το αίτημα");
  expect(about({ wasAccepted: true }, "cancelled_by_customer").subject).toBe("Ο πελάτης ακύρωσε το ραντεβού");
});

test("Ρ5 an email that waited does not leave when it is no longer true", () => {
  const now = (status: string, proposal = false): Details => ({ status, proposal });
  for (const kind of ["requested", "answer_reminder", "no_answer_yet"]) {
    expect(stillTrue(kind, now("pending"))).toBe(true);
    for (const over of ["cancelled", "confirmed", "declined", "expired"]) expect(stillTrue(kind, now(over)), `${kind}, ${over}`).toBe(false);
  }
  expect(stillTrue("time_proposed", now("pending", true))).toBe(true);
  expect(stillTrue("time_proposed", now("confirmed"))).toBe(false);
  for (const kind of ["confirmed", "day_before", "did_it_happen"]) expect(stillTrue(kind, now("cancelled")), kind).toBe(false);
  // How something ended is always told, and what we could not read is sent
  for (const kind of ["declined", "expired", "cancelled_by_customer", "cancelled_by_professional", "said_not_happened"])
    expect(stillTrue(kind, now(kind === "declined" ? "declined" : "cancelled")), kind).toBe(true);
  expect(stillTrue("requested", null)).toBe(true);
  expect(stillTrue("new_review", now("completed"))).toBe(true);
});
