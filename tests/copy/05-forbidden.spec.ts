// What must NOT be possible. Straight to the database, without our pages,
// because that is how someone who means harm would try.
import { test, expect, pro, root, must, cleanSlate, dbAs, visitor, makeBooking, bookingStatus, customerId, day, hasMigration, type Person } from "./lib";

test.beforeEach(cleanSlate);

/** Nothing came back and nothing changed: refused, or no row matched */
const nothing = (r: { data: unknown; error: unknown }) => r.error !== null || (r.data as unknown[] | null)?.length === 0;

test("Χ1 only an admin opens the admin", async ({ as }) => {
  for (const person of ["customer", "pro"] as Person[]) {
    const page = await as(person);
    await page.goto("/admin?tab=professionals");
    // Sent away, or told that the page is for the staff; never the menu or a name
    await expect(page.getByRole("button", { name: "Επαγγελματίες" }).or(page.getByRole("link", { name: "Ρυθμίσεις" }))).toHaveCount(0);
    expect(await page.content()).not.toContain("eleni.ilektrologos");
  }
});

test("Χ2 nobody reads another person's bookings", async () => {
  const b = await makeBooking("customer", "pro");
  for (const c of [visitor(), await dbAs("customer2"), await dbAs("pro2")])
    expect(nothing(await c.from("bookings").select("id").eq("id", b.id))).toBe(true);
  for (const c of [await dbAs("customer"), await dbAs("pro")])
    expect((await must(c.from("bookings").select("id").eq("id", b.id))).length).toBe(1);
});

test("Χ3 nobody answers or deletes another person's booking", async () => {
  const b = await makeBooking("customer", "pro");
  for (const c of [visitor(), await dbAs("customer2"), await dbAs("pro2")]) {
    expect(nothing(await c.from("bookings").update({ status: "cancelled" }).eq("id", b.id).select("id"))).toBe(true);
    expect(nothing(await c.from("bookings").delete().eq("id", b.id).select("id"))).toBe(true);
  }
  expect(await bookingStatus(b.id)).toBe("pending");
});

test("Χ4 the list of customers is closed", async () => {
  for (const p of ["customer", "pro"] as Person[]) {
    const c = await dbAs(p);
    expect(nothing(await c.from("customers").select("id").neq("user_id", c.uid))).toBe(true);
  }
  expect(nothing(await visitor().from("customers").select("id"))).toBe(true);
});

test("Χ5 phones and emails of professionals cannot be taken as a list", async () => {
  for (const c of [visitor(), await dbAs("customer"), await dbAs("pro2")])
    for (const column of ["phone", "email"])
      expect(nothing(await c.from("professionals").select(column)), column).toBe(true);
});

test("Χ6 nobody makes themselves admin or changes the site's settings", async () => {
  const role = await must(root.from("roles").select("id").eq("name", "admin").single());
  for (const p of ["customer", "pro"] as Person[]) {
    const c = await dbAs(p);
    expect(nothing(await c.from("user_roles").insert({ user_id: c.uid, role_id: role.id }).select())).toBe(true);
    expect(nothing(await c.from("platform_settings").update({ value: 0 }).eq("key", "free_trial_months").select())).toBe(true);
    expect(nothing(await c.from("categories").update({ name_el: "x" }).eq("id", "plumber").select())).toBe(true);
  }
});

test("Χ7 a professional gets no free months, stars or badges by themselves", async () => {
  const c = await dbAs("pro");
  const { id } = await pro("pro");
  const before = await must(root.from("professionals").select("rating, featured, tier, status").eq("id", id).single());
  await c.from("subscriptions").update({ ends_at: "2099-01-01", payment_status: "verified" }).eq("professional_id", id);
  await c.from("professionals").update({ rating: 5, featured: true, tier: "free" }).eq("id", id);
  expect(await must(root.from("professionals").select("rating, featured, tier, status").eq("id", id).single())).toEqual(before);
  const sub = await must(root.from("subscriptions").select("ends_at, payment_status").eq("professional_id", id).single());
  expect(sub.payment_status).toBe("pending");
  expect(sub.ends_at < "2098").toBe(true);
});

test("Χ8 a professional cannot touch reviews or a colleague's prices", async () => {
  const mine = await pro("pro"), other = await pro("pro2");
  await must(root.from("reviews").insert({ customer_id: await customerId("customer"), professional_id: mine.id, rating: 1, type: "user", text: "Δεν ήρθε" }).select("id"));
  const c = await dbAs("pro");
  await c.from("reviews").update({ rating: 5 }).eq("professional_id", mine.id);
  await c.from("reviews").delete().eq("professional_id", mine.id);
  expect((await must(root.from("reviews").select("rating")))[0].rating).toBe(1);
  expect(nothing(await c.from("professional_services").update({ price: 1 }).eq("professional_id", other.id).select())).toBe(true);
  expect(nothing(await c.from("professional_services").insert({ professional_id: other.id, name_el: "x" }).select())).toBe(true);
});

test("Χ9 no 'verified' review without a job that happened", async () => {
  // Known gap until migration 031 is merged. From then on this line does nothing and the test must pass.
  test.fail(!hasMigration("031"), "closed by migration 031");
  const c = await dbAs("customer");
  const booking = await makeBooking("customer", "pro");           // still waiting for an answer
  await c.from("reviews").insert({ customer_id: await customerId("customer"), professional_id: (await pro("pro")).id, booking_id: booking.id, rating: 5, type: "verified" });
  expect((await must(root.from("reviews").select("type"))).filter((r) => r.type === "verified")).toEqual([]);
  // A professional may not turn a cancelled or a future booking into a finished job
  const p = await dbAs("pro");
  const cancelled = await makeBooking("customer", "pro", { status: "cancelled" });
  await p.from("bookings").update({ status: "completed" }).eq("id", cancelled.id);
  expect(await bookingStatus(cancelled.id)).toBe("cancelled");
  const future = await makeBooking("customer", "pro", { status: "confirmed", booking_date: day(20) });
  await p.from("bookings").update({ status: "completed" }).eq("id", future.id);
  expect(await bookingStatus(future.id)).toBe("confirmed");
});

test("Χ10 no booking in the past, at night, or with a price of one's own", async () => {
  // Known gap until migration 031 is merged. From then on this line does nothing and the test must pass.
  test.fail(!hasMigration("031"), "closed by migration 031");
  const c = await dbAs("customer");
  const row = { customer_id: await customerId("customer"), professional_id: (await pro("pro")).id, booking_mode: "full", booking_date: day(5), start_time: "10:00", end_time: "11:00" };
  const service = await must(root.from("professional_services").select("id").eq("professional_id", row.professional_id).single());
  const services = [{ service_id: service.id, name: "Επίσκεψη και έλεγχος", duration: 60, price: 40 }];
  for (const wrong of [
    { booking_date: day(-3) }, { start_time: "03:00", end_time: "04:00" },
    { services, total_price: 0.01 }, { services, total_price: -500 }, { services, total_price: 40, description: "x".repeat(100_000) },
  ]) {
    const { error } = await c.from("bookings").insert({ ...row, services, total_price: 40, ...wrong });
    expect(error, JSON.stringify(wrong).slice(0, 60)).not.toBeNull();
  }
});

test("Χ11 files: only in one's own folder, only pictures", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const c = await dbAs("customer"), p = await dbAs("pro");
  const put = (who: typeof c | ReturnType<typeof visitor>, bucket: string, path: string, body: Buffer, contentType: string) =>
    who.storage.from(bucket).upload(path, body, { contentType, upsert: true });
  expect((await put(c, "avatars", `${c.uid}/a.png`, png, "image/png")).error).toBeNull();
  expect((await put(c, "avatars", `${p.uid}/a.png`, png, "image/png")).error).not.toBeNull();
  expect((await put(visitor(), "avatars", `x/a.png`, png, "image/png")).error).not.toBeNull();
  expect((await put(c, "avatars", `${c.uid}/a.html`, Buffer.from("<script>"), "text/html")).error).not.toBeNull();
  expect((await put(c, "business", `${c.uid}/a.svg`, Buffer.from("<svg/>"), "image/svg+xml")).error).not.toBeNull();
  expect((await put(c, "avatars", `${c.uid}/big.png`, Buffer.alloc(6e6), "image/png")).error).not.toBeNull();
});

test("Χ12 messages to us can be sent but not read", async () => {
  await must(root.from("contact_messages").insert({ name: "x", email: "x@trustia.test", message: "μυστικό" }).select("id"));
  for (const c of [visitor(), await dbAs("customer"), await dbAs("pro")])
    for (const table of ["contact_messages", "notification_requests", "audit_log"])
      expect(nothing(await c.from(table).select("*")), table).toBe(true);
});

test("Χ13 the site cannot be shown inside another site, and links after sign-in stay here", async ({ page }) => {
  const h = (await page.goto("/login"))!.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
  await page.goto("/login?next=https://example.com/");
  await page.locator("input[type=email]").fill("maria.pelatis@trustia.test");
  await page.locator("input[type=password]").fill("Copy-only-2026!");
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  expect(new URL(page.url()).hostname).toBe("localhost");
});

test("Χ15 paid services of Google are not open to programs without an account", async ({ request }) => {
  const r = await request.post("/api/translate", { data: { text: "καλημέρα", target: "en" } });
  expect(r.status()).toBe(401);
});
