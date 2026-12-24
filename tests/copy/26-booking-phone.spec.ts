// The customer's phone number in a booking (migration 117): asked for once,
// seen by one professional, and gone from their view after a "no".
import { execFileSync } from "node:child_process";
import { test, expect, root, must, cleanSlate, dbAs, visitor, makeBooking, customerId, pro, day, press, SENT, type Person } from "./lib";

test.beforeEach(cleanSlate);

/** The private table can only be reached from inside the database of the copy */
const sql = (text: string) => execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qtA"], { input: text, encoding: "utf8" }).trim();

const PHONE = "6900000123";
const MAIL  = "someone@example.com";
const contact = { customer_phone: PHONE, customer_email: MAIL };
const setPhone = async (who: Person, id: string, phone: string) => (await dbAs(who)).rpc("set_booking_phone", { p_booking_id: id, p_phone: phone });
/** What this person can read, straight from the database */
const seenBy = async (who: Person, id: string) =>
  must((await dbAs(who)).from("bookings").select("customer_phone, customer_email").eq("id", id).single());
const act = async (who: Person, id: string, action: string) =>
  must((await dbAs(who)).rpc("booking_action", { p_booking_id: id, p_action: action, p_reason: null }).select().then((r) => ({ data: r.data ?? true, error: r.error })));

test("Τ40 a number given once is offered in the next request, with a line on who sees it", async ({ as }) => {
  await must(root.from("customers").update({ phone: null }).eq("id", await customerId("customer")).select("id"));
  await makeBooking("customer", "pro", { ...contact, booking_date: day(9) });
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await expect(page.locator("#booking-phone")).toHaveValue(PHONE);
  await expect(page.getByText("Το δίνουμε μόνο σε αυτόν τον επαγγελματία")).toBeVisible();
  await page.locator("#booking-date").fill(day(4));
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText(SENT)).toBeVisible();
  const { id } = await must(root.from("bookings").select("id").eq("professional_id", (await pro("pro2")).id).single());
  const boss = await as("pro2");
  await boss.goto(`/bookings/${id}`);
  await expect(boss.locator(`a[href="tel:${PHONE}"]`)).toBeVisible();
});

test("Τ41 the customer adds, corrects and removes the number after sending", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const boss = await as("pro2");
  await boss.goto(`/bookings/${b.id}`);
  await expect(boss.getByText("Δεν άφησε τηλέφωνο")).toBeVisible();

  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await page.getByRole("button", { name: /Πρόσθεσε τηλέφωνο/ }).click();
  await page.locator("#booking-phone").fill("12");
  await page.getByRole("button", { name: "Αποθήκευση" }).click();
  await expect(page.getByText("Το τηλέφωνο δεν είναι σωστό")).toBeVisible();
  await page.locator("#booking-phone").fill(PHONE);
  await page.getByRole("button", { name: "Αποθήκευση" }).click();
  await expect(page.getByText("Αποθηκεύτηκε.")).toBeVisible();
  await expect(page.getByText(`Το τηλέφωνό σου: ${PHONE}`)).toBeVisible();
  await boss.reload();
  await expect(boss.locator(`a[href="tel:${PHONE}"]`)).toBeVisible();

  await page.getByRole("button", { name: "Άλλαξε τηλέφωνο" }).click();
  await page.locator("#booking-phone").fill("");
  await page.getByRole("button", { name: "Αποθήκευση" }).click();
  await expect(page.getByText("Το τηλέφωνο αφαιρέθηκε.")).toBeVisible();
  await expect.poll(async () => (await seenBy("pro2", b.id)).customer_phone).toBeNull();
});

test("Τ42 after a no, the phone and email are gone for the professional, and still go to the next one", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", contact);
  const boss = await as("pro2");
  await boss.goto(`/bookings/${b.id}`);
  await expect(boss.locator(`a[href="tel:${PHONE}"]`)).toBeVisible();
  await press.decline(boss);
  await expect(boss.locator(`a[href="tel:${PHONE}"]`)).toHaveCount(0);
  expect(await seenBy("pro2", b.id)).toEqual({ customer_phone: null, customer_email: null });

  // For a moment the plumber is an electrician too, so that there is somebody else to ask
  const other = await must(root.from("professionals").select("id, category_id, booking_mode").eq("id", (await pro("pro")).id).single());
  try {
    await must(root.from("professionals").update({ category_id: (await pro("pro2")).category_id, booking_mode: "date" }).eq("id", other.id).select("id"));
    const id = await must((await dbAs("customer")).rpc("send_to_another", { p_booking_id: b.id, p_professional_id: other.id })) as unknown as string;
    expect(await must(root.from("bookings").select("customer_phone, customer_email").eq("id", id).single())).toEqual(contact);
  } finally {
    await must(root.from("professionals").update({ category_id: other.category_id, booking_mode: other.booking_mode }).eq("id", other.id).select("id"));
  }
});

test("Τ43 the same after a cancellation from either side and after no answer; an accepted or finished job keeps them", async () => {
  const [byCustomer, byPro, unanswered, done] = await Promise.all([4, 5, 6, 7].map((d) => makeBooking("customer", "pro2", { ...contact, booking_date: day(d) })));
  await act("customer", byCustomer.id, "cancel");
  await act("pro2", byPro.id, "accept");
  expect(await seenBy("pro2", byPro.id)).toEqual(contact);
  await act("pro2", byPro.id, "cancel");
  await must(root.from("bookings").update({ status: "expired" }).eq("id", unanswered.id).select("id"));
  await must(root.from("bookings").update({ status: "completed" }).eq("id", done.id).select("id"));
  for (const b of [byCustomer, byPro, unanswered])
    expect(await seenBy("pro2", b.id)).toEqual({ customer_phone: null, customer_email: null });
  expect(await seenBy("pro2", done.id)).toEqual(contact);
});

test("Τ44 only the customer of an open booking sets the number, and only a number", async () => {
  const b = await makeBooking("customer", "pro2", contact);
  for (const who of ["pro2", "pro", "customer2"] as Person[])
    expect((await setPhone(who, b.id, "6911111111")).error?.message, who).toBe("not_yours");
  expect((await visitor().rpc("set_booking_phone", { p_booking_id: b.id, p_phone: "6911111111" })).error).not.toBeNull();
  for (const bad of ["12", "call me at home", "69000001230000000000000", "javascript:alert(1)", "6900000123;ext=1"])
    expect((await setPhone("customer", b.id, bad)).error?.message, bad).toBe("bad_phone");
  // Past the function, straight at the column
  await (await dbAs("pro2")).from("bookings").update({ customer_phone: "6911111111" }).eq("id", b.id);
  expect((await seenBy("pro2", b.id)).customer_phone).toBe(PHONE);

  await act("pro2", b.id, "decline");
  expect((await setPhone("customer", b.id, "6911111111")).error?.message).toBe("changed_meanwhile");
  // The table behind it does not exist for a browser
  for (const who of ["pro2", "customer"] as Person[])
    expect((await (await dbAs(who)).schema("private" as "public").from("closed_booking_contacts").select("*")).error, who).not.toBeNull();
});

test("Τ45 an account that is deleted takes along what was put away", async () => {
  const b = await makeBooking("customer", "pro2", contact);
  await act("pro2", b.id, "decline");
  const kept = () => sql("SELECT count(*) FROM private.closed_booking_contacts WHERE phone = '" + PHONE + "'");
  expect(kept()).toBe("1");
  // Only the mark of a deleted account, and undone again: the person is needed by other stories
  sql(`BEGIN; UPDATE public.customers SET deleted_at = now() WHERE id = '${await customerId("customer")}';
       DO $$ BEGIN IF EXISTS (SELECT 1 FROM private.closed_booking_contacts WHERE phone = '${PHONE}') THEN RAISE EXCEPTION 'still there'; END IF; END $$; ROLLBACK;`);
});

test("Τ46 what was put away is deleted when the time of the booking has come, even if nothing else closes", async () => {
  const [past, ahead] = await Promise.all([4, 5].map((d) => makeBooking("customer", "pro2", { ...contact, booking_date: day(d) })));
  await act("pro2", past.id, "decline");
  await act("pro2", ahead.id, "decline");
  sql(`UPDATE private.closed_booking_contacts SET keep_until = now() - interval '1 minute' WHERE booking_id = '${past.id}'`);
  // The hourly job itself, exactly as it is planned
  const job = sql("SELECT schedule || '|' || command FROM cron.job WHERE jobname = 'forget-closed-contacts' AND active");
  expect(job).toMatch(/^40 \* \* \* \*\|DELETE/);
  sql(job.slice(job.indexOf("|") + 1));
  expect(sql(`SELECT booking_id FROM private.closed_booking_contacts WHERE booking_id IN ('${past.id}', '${ahead.id}')`)).toBe(ahead.id);
});
