// A price by agreement, and an arrival within two hours (migration 132)
import { test, expect, SENT, SEND_HOUR, cleanSlate, day, dbAs, makeBooking, must, pro, root } from "./lib";
import { arrivalEnd, totalText } from "../../lib/bookings";
import { notificationEmail } from "../../supabase/functions/send-notification-emails/template";

const FIRST = "Επίσκεψη και έλεγχος", TALK = "Αλλαγή σωλήνων";
test.beforeEach(cleanSlate);
test.afterEach(async () => {
  const { id } = await pro("pro");
  await must(root.from("professionals").update({ arrival_window: null }).eq("id", id).select("id"));
  await root.from("professional_services").delete().eq("professional_id", id).eq("name_el", TALK);
});
const newest = async () => (await must(root.from("bookings").select("id, start_time, end_time, arrival_minutes, services, total_price").order("created_at", { ascending: false }).limit(1).single())) as
  { id: string; arrival_minutes: number | null; services: { price: number | null }[]; total_price: number | null };

test("Σ11 book a priced service and one by agreement: no invented total, two hours for the arrival", async ({ as }) => {
  const { id, slug } = await pro("pro");
  await must(root.from("professional_services").insert({ professional_id: id, name_el: TALK, duration_minutes: 30, price: null, sort_order: 9 }).select("id"));
  const page = await as("customer");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/professional/${slug}`);
  await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).last().click();
  const form = page.getByRole("dialog");
  await form.getByRole("checkbox", { name: new RegExp(FIRST) }).check();
  await form.getByRole("checkbox", { name: new RegExp(TALK) }).check();
  await expect(form.getByText("+ κατόπιν συνεννόησης")).toBeVisible();
  await form.getByRole("button", { name: /Επόμενο/ }).click();
  await form.locator("input[type=date]").fill(day(4));
  await expect(form.getByText("Η άφιξη γίνεται μέσα σε δύο ώρες")).toBeVisible();
  await form.getByRole("button", { name: "11:00", exact: true }).click();
  await expect(form.getByText("Άφιξη 11:00 με 13:00")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "nothing sticks out at 320 px").toBeLessThanOrEqual(320);
  await form.getByRole("button", { name: /Επόμενο/ }).click();
  await form.getByRole("button", { name: SEND_HOUR }).click();
  await expect(page.getByText(SENT)).toBeVisible();

  const b = await newest();
  expect(b.arrival_minutes).toBe(120);
  expect(b.services.map((s) => s.price).sort()).toEqual([40, null]);
  expect(b.total_price).toBe(40);
  for (const [who, path] of [["customer", `/bookings/${b.id}`], ["customer", "/my-bookings"], ["pro", `/bookings/${b.id}`], ["pro", "/dashboard?tab=bookings"]] as const) {
    const g = await as(who);
    await g.goto(path);
    await expect(g.getByText(/Άφιξη 11:00 με 13:00/).first(), `${who} ${path}`).toBeVisible();
    await expect(g.getByText("40 € + κατόπιν συνεννόησης").first(), `${who} ${path}`).toBeVisible();
  }
  // The notification says it too; its deadline stays a single hour
  const [note] = (await must(root.from("notifications").select("body").eq("booking_id", b.id).eq("kind", "requested"))) as { body: string }[];
  expect(note.body).toMatch(/^\d\d\/\d\d\/\d{4}, άφιξη 11:00 με 13:00\. Απάντησε έως \d\d\/\d\d στις \d\d:\d\d\.$/);
});

test("Σ12 the professional switches to an exact hour: only new bookings change", async ({ as }) => {
  const { id } = await pro("pro");
  const before = await makeBooking("customer", "pro", { booking_mode: "full", start_time: "10:00", end_time: "11:00", arrival_minutes: 5 });
  const boss = await as("pro");
  await boss.goto("/dashboard?tab=profile");
  const box = boss.getByRole("checkbox", { name: /Άφιξη μέσα σε δύο ώρες/ });
  await expect(box).toBeChecked();
  await box.uncheck();
  await boss.locator("form button[type=submit]").first().click();
  await expect.poll(async () => (await must(root.from("professionals").select("arrival_window").eq("id", id).single())).arrival_window).toBe(false);
  const after = await makeBooking("customer2", "pro", { booking_mode: "full", start_time: "15:00", end_time: "16:00" });
  const minutes = async (b: string) => (await must(root.from("bookings").select("arrival_minutes").eq("id", b).single())).arrival_minutes;
  expect(await minutes(before.id), "whatever was sent, the rule decides").toBe(120);
  expect(await minutes(after.id)).toBeNull();
  await must(root.from("bookings").update({ start_time: "12:00", end_time: "13:00" }).eq("id", before.id).select("id"));
  expect(await minutes(before.id), "another time keeps the promise").toBe(120);
});

test("Σ13 hairdressers and lessons keep the exact hour, a day without an hour shows none", async ({ as }) => {
  const exact = (await must(root.from("categories").select("id").eq("arrival_window", false))) as { id: string }[];
  expect(exact.map((c) => c.id)).toEqual(expect.arrayContaining(["hairdresser", "tutoring", "babysitting"]));
  expect(exact.map((c) => c.id)).not.toEqual(expect.arrayContaining(["plumber"]));
  const b = await makeBooking("customer", "pro2");
  // The rule is known from the request on, for a proposal of another time (176). The page speaks of no hours
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByRole("heading", { name: /^Στάλθηκε/ })).toBeVisible();
  await expect(page.getByText(/Άφιξη/)).toHaveCount(0);
});

test("Σ14 the trade of the job decides, the choice of the professional comes first", async () => {
  const { id } = await pro("pro"); // a plumber
  const minutes = async (p_category_id?: string) => must(root.rpc("arrival_minutes", { p_professional_id: id, ...(p_category_id && { p_category_id }) }));
  expect(await minutes()).toBe(120);
  expect(await minutes("hairdresser")).toBeNull();
  await must(root.from("professionals").update({ arrival_window: true }).eq("id", id).select("id"));
  expect(await minutes("hairdresser")).toBe(120);
  await must(root.from("professionals").update({ arrival_window: null }).eq("id", id).select("id"));
});

test("Σ15 a hairdresser who is also a plumber: two hours for the plumbing, the exact hour for the hair", async ({ as }) => {
  const { id, slug } = await pro("pro");
  const trades = (category_id: string, category_ids: string[]) => must(root.from("professionals").update({ category_id, category_ids }).eq("id", id).select("id"));
  await trades("hairdresser", ["hairdresser", "plumber"]);
  try {
    const page = await as("customer");
    for (const [trade, minutes] of [["plumber", 120], ["hairdresser", null], ["painter", null]] as const) {
      await cleanSlate();
      await page.goto(`/professional/${slug}?trade=${trade}`);
      await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).last().click();
      const form = page.getByRole("dialog");
      await form.getByRole("checkbox", { name: new RegExp(FIRST) }).check();
      await form.getByRole("button", { name: /Επόμενο/ }).click();
      await form.locator("input[type=date]").fill(day(4));
      await expect(form.getByRole("button", { name: "11:00", exact: true })).toBeVisible();
      await expect(form.getByText("Η άφιξη γίνεται μέσα σε δύο ώρες"), trade).toHaveCount(minutes ? 1 : 0);
      await form.getByRole("button", { name: "11:00", exact: true }).click();
      await form.getByRole("button", { name: /Επόμενο/ }).click();
      await form.getByRole("button", { name: SEND_HOUR }).click();
      await expect(page.getByText(SENT)).toBeVisible();
      expect((await newest()).arrival_minutes, trade).toBe(minutes);
    }
  } finally {
    await trades("plumber", ["plumber"]);
  }
});

test("Χ96 nobody says 'it did not happen' while the two hours still run", async () => {
  const c = await dbAs("customer");
  const now = new Date();
  const at = (minutes: number) => {
    const t = new Date(now.getTime() - minutes * 60_000);
    const [date, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Athens", dateStyle: "short", timeStyle: "medium" }).format(t).split(" ");
    return { booking_mode: "full", status: "confirmed", booking_date: date, start_time: time };
  };
  const no = (id: string) => c.rpc("booking_action", { p_booking_id: id, p_action: "not_happened" });
  const early = await makeBooking("customer", "pro", at(30));
  expect((await no(early.id)).error?.message).toBe("too_early");
  const late = await makeBooking("customer", "pro", at(125));
  expect((await no(late.id)).error).toBeNull();
  // The customer cannot write the promise either
  const { id } = await pro("pro");
  await c.from("bookings").update({ arrival_minutes: 600 }).eq("id", early.id);
  expect((await must(root.from("bookings").select("arrival_minutes").eq("id", early.id).single())).arrival_minutes).toBe(120);
  expect((await c.from("professionals").update({ arrival_window: false }).eq("id", id).select("id")).data ?? []).toHaveLength(0);
});

test("Ρ6 the words: emails, totals, midnight", () => {
  const email = (arrival: number | null, en = false) => notificationEmail({ title: "τ", body: "κ", link: "/bookings/1", kind: "confirmed",
    details: { person: "Νίκος", date: "2027-01-14", time: "16:00:00", arrival } }, en, { site: "https://www.trustia.gr", demo: false }).text;
  expect(email(120)).toContain("Άφιξη: 16:00 με 18:00");
  expect(email(120, true)).toContain("Arrival: 16:00 to 18:00");
  expect(email(null)).toContain("Ώρα: 16:00");
  expect(email(120)).not.toContain("€");
  expect(arrivalEnd("23:00", 120)).toBe("23:59");
  const say = (greek: string) => greek;
  expect(totalText([{ price: 0 }], say)).toBe("Δωρεάν");
  expect(totalText([{ price: null }, { price: null }], say)).toBe("Κατόπιν συνεννόησης");
  expect(totalText([{ price: 10 }, { price: 5.5 }], say)).toBe("15,50\u00a0€");
});
