// Another time, "book again" and the yearly service reminders
// (migration 041). Every rule in detail: tests/db/other_time_and_reminders.sql
import { test, expect, root, must, cleanSlate, dbAs, visitor, makeBooking, customerId, day } from "./lib";

test.beforeEach(cleanSlate);

const booking = (id: string) =>
  must(root.from("bookings").select("status, booking_date, start_time, proposed_by").eq("id", id).single());

test("Π20 the professional proposes another time and the customer says yes", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const boss = await as("pro2");
  await boss.goto(`/bookings/${b.id}`);
  await boss.getByRole("button", { name: "Μπορώ άλλη ώρα" }).click();
  await boss.getByLabel("Μέρα").fill(day(5));
  await boss.getByLabel(/^Ώρα/).fill("17:00");
  await boss.getByRole("button", { name: "Στείλε την πρόταση" }).click();
  await expect.poll(() => booking(b.id)).toMatchObject({ status: "pending", proposed_by: "professional" });
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await page.getByRole("button", { name: "Ναι, με βολεύει" }).click();
  await expect(page.getByRole("heading", { name: "Το ραντεβού κλείστηκε" })).toBeVisible();
  expect(await booking(b.id)).toEqual({ status: "confirmed", booking_date: day(5), start_time: "17:00:00", proposed_by: null });
});

test("Π21 book again: the form opens with what was asked last time", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2), description: "Κάηκε μια πρίζα" });
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await page.getByRole("link", { name: "Κλείσε ξανά" }).click();
  await expect(page.locator("#booking-desc")).toHaveValue("Κάηκε μια πρίζα");
});

test("Π22 a service reminder is off until asked for, and goes away with one press", async ({ as }) => {
  const mine = async () => (await must(root.from("service_reminders").select("category_id").eq("customer_id", await customerId("customer")))).length;
  await must(root.from("service_reminders").delete().eq("customer_id", await customerId("customer")).select("category_id"));
  const page = await as("customer");
  await page.goto("/my-bookings");
  const heating = page.getByRole("switch", { name: /Service λέβητα/ });
  await expect(heating).not.toBeChecked();
  await heating.click();
  await expect(page.getByText(/Θα σου το θυμίσουμε/)).toBeVisible();
  expect(await mine()).toBe(1);
  await heating.click();
  await expect(heating).not.toBeChecked();
  await expect.poll(mine).toBe(0);
});

test("Χ30 nobody moves another person's booking, or agrees with themselves", async () => {
  const b = await makeBooking("customer", "pro2");
  for (const c of [visitor(), await dbAs("customer2"), await dbAs("pro")])
    expect((await c.rpc("propose_time", { p_booking_id: b.id, p_date: day(6) })).error).not.toBeNull();
  const boss = await dbAs("pro2");
  expect((await boss.rpc("propose_time", { p_booking_id: b.id, p_date: day(6) })).error).toBeNull();
  for (const c of [visitor(), await dbAs("customer2"), await dbAs("pro"), boss])
    expect((await c.rpc("answer_time", { p_booking_id: b.id, p_yes: true, p_date: day(6) })).error).not.toBeNull();
  // Writing the columns by hand changes nothing
  await (await dbAs("customer")).from("bookings").update({ proposed_by: null, booking_date: day(9) }).eq("id", b.id);
  expect(await booking(b.id)).toMatchObject({ status: "pending", booking_date: day(3), proposed_by: "professional" });
});

test("Χ31 service reminders: only one's own, and only through the switch", async () => {
  const c = await dbAs("customer");
  expect((await c.rpc("set_service_reminder", { p_category_id: "hvac", p_on: true })).error).toBeNull();
  for (const other of [visitor(), await dbAs("customer2"), await dbAs("pro")])
    expect((await other.from("service_reminders").select("category_id")).data ?? []).toEqual([]);
  expect((await c.from("service_reminders").insert({ customer_id: await customerId("customer"), category_id: "heating", next_on: day(0) })).error).not.toBeNull();
  expect((await c.from("service_reminders").update({ next_on: day(0) }).eq("category_id", "hvac")).error).not.toBeNull();
  expect((await c.rpc("set_service_reminder", { p_category_id: "hvac", p_on: false })).error).toBeNull();
});
