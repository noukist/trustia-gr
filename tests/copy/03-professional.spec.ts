// Professional stories: register, answer requests, keep the page up to date
import { test, expect, press, pro, root, must, cleanSlate, makeBooking, bookingStatus, day, signIn, PASSWORD } from "./lib";

test.beforeEach(cleanSlate);

test("Ζ1 register as a professional, with a typed town and no list to pick from", async ({ page }) => {
  // The suggestions of places cost money and are off on the copy, as they were on live in December 2026
  const email = `neos.texnitis.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(made.error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/register/professional");
  const next = page.getByRole("button", { name: "Επόμενο" });
  await page.getByRole("button", { name: "Ελαιοχρωματιστής" }).click();
  await next.click();
  await next.click();
  await next.click();
  await page.getByLabel("Όνομα *").fill("Σάκης");
  await page.getByLabel("Επώνυμο *").fill("Μπογιατζής");
  await page.getByLabel("Τηλέφωνο *").fill("2100000009");
  const suggestions = page.waitForResponse(/\/api\/places/);
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  expect((await (await suggestions).json()).predictions).toEqual([]);
  await next.click();
  for (const box of await page.getByRole("checkbox").all()) if (await box.isVisible()) await box.check();
  await page.getByRole("button", { name: "Ολοκλήρωση Εγγραφής" }).click();
  await expect(page).toHaveURL(/dashboard/);
  const [row] = await must(root.from("professionals").select("city, category_id").eq("user_id", made.data.user!.id));
  expect(row).toMatchObject({ city: "Λάρισα", category_id: "painter" });
});

for (const tab of ["overview", "profile", "bookings", "reviews", "availability", "areas", "business", "referrals", "subscription"])
  test(`Ζ2 dashboard tab opens: ${tab}`, async ({ as }) => {
    const page = await as("pro");
    expect((await page.goto(`/dashboard?tab=${tab}`))!.status()).toBe(200);
    await expect(page.locator("main h1, main h2, main h3").first()).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "pixels wider than the phone").toBeLessThanOrEqual(0);
  });

test("Ζ3 accept a request, then the customer sees it", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  await press.accept(page);
  await expect.poll(() => bookingStatus(b.id)).toBe("confirmed");
  const customer = await as("customer");
  await customer.goto("/my-bookings");
  await expect(customer.getByText(/Επιβεβαιωμέν|Κλεισμένο/).first()).toBeVisible();
});

test("Ζ4 decline a request", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  await press.decline(page);
  await expect.poll(() => bookingStatus(b.id)).toBe("declined");
});

test("Ζ5 finish a job whose day has passed", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-1) });
  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  await press.done(page);
  await expect.poll(() => bookingStatus(b.id)).toBe("completed");
});

test("Ζ6 change the text of the profile: visitors read the new one", async ({ as, page }) => {
  const text = `Νέο κείμενο ${Date.now()}`;
  const boss = await as("pro2");
  await boss.goto("/dashboard?tab=profile");
  await boss.locator("textarea").first().fill(text);
  await boss.locator("form button[type=submit]").first().click();
  await expect.poll(async () => (await must(root.from("professionals").select("bio").eq("id", (await pro("pro2")).id).single())).bio).toBe(text);
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await expect(page.getByText(text).first()).toBeVisible();
});

test("Ζ50 a new request is seen, however many later bookings there are", async ({ as }) => {
  await cleanSlate();
  await makeBooking("customer", "pro2", { booking_date: day(2), description: "Το αίτημα για μεθαύριο" });
  const { customer_id, professional_id } = (await root.from("bookings").select("customer_id, professional_id").limit(1).single()).data!;
  const { error } = await root.from("bookings").insert(Array.from({ length: 60 }, (_, i) => ({
    customer_id, professional_id, customer_name: "Δοκιμή", booking_date: day(10 + i), booking_mode: "date", status: "confirmed",
  })));
  expect(error).toBeNull();

  const page = await as("pro2");
  await page.goto("/dashboard?tab=bookings");
  await expect(page.getByText("Το αίτημα για μεθαύριο")).toBeVisible();
  await cleanSlate();
});
