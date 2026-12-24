// Customer stories: sign up, sign in, find, call, book, cancel, review
import { test, expect, SENT, SEND_HOUR, press, pro, root, must, cleanSlate, signIn, newestEmail, makeBooking, bookingStatus, customerId, visitor, day, PEOPLE, PASSWORD } from "./lib";

test.beforeEach(cleanSlate);

test("Π1 sign up with email, open the link of the email, be signed in", async ({ page }) => {
  const email = `neos.${Date.now()}@trustia.test`;
  const start = Date.now() - 1000;
  await page.goto("/register");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#confirmPassword").fill(PASSWORD);
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();
  const mail = await newestEmail(email, start);
  expect(mail.link).not.toBe("");
  await page.goto(mail.link);
  await expect(page.locator("main").getByRole("link", { name: /επαγγελματ/i }).first()).toBeVisible(); // "your account is ready"
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/my-bookings/);
});

test("Π2 a wrong password is refused with a message", async ({ page }) => {
  await signIn(page, PEOPLE.customer.email, "lathos-kodikos-1");
  await expect(page.getByRole("alert").filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/login/);
});

test("Π3 forgotten password: the email's link sets a new one, the old one stops working", async ({ page }) => {
  const email = `xexase.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(made.error).toBeNull();
  const start = Date.now() - 1000;
  await page.goto("/login");
  await page.getByRole("button", { name: /Ξέχασ/ }).click();
  await page.locator("#reset-email").fill(email);
  await page.locator("#reset-email").press("Enter");
  await page.goto((await newestEmail(email, start)).link);
  await expect(page).toHaveURL(/reset-password/);
  const fields = page.locator("input[type=password]");
  await fields.nth(0).fill("Kainourgios-2026!");
  await fields.nth(1).fill("Kainourgios-2026!");
  await page.locator("form button[type=submit]").click();
  await expect.poll(async () =>
    (await visitor().auth.signInWithPassword({ email, password: PASSWORD })).error?.message ?? "still opens").toMatch(/invalid/i);
});

test("Π4 one press shows the phone, ready to call", async ({ as }) => {
  const p = await pro("pro3");
  const page = await as("customer");
  await page.goto(`/professional/${p.slug}`);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  await expect(page.getByText(p.phone).first()).toBeVisible();
  await expect(page.locator(`a[href*="${p.phone}"]`).first()).toBeVisible();
});

test("Π5 book a date: the customer sees success, the professional gets the request", async ({ as }) => {
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await page.locator("#booking-date").fill(day(3));
  await page.locator("#booking-desc").fill("Κάηκε μια πρίζα");
  await page.getByRole("button", { name: "Αποστολή Αιτήματος" }).click();
  await expect(page.getByText(SENT)).toBeVisible();
  await page.goto("/my-bookings");
  await expect(page.getByText("Κάηκε μια πρίζα")).toBeVisible();
  const boss = await as("pro2");
  await boss.goto("/dashboard?tab=bookings");
  await expect(boss.getByText("Κάηκε μια πρίζα")).toBeVisible();
});

test("Π6 book service, day and hour: right price, right hour", async ({ as }) => {
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).first().click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await page.locator("input[type=date]").fill(day(4));
  await page.getByRole("button", { name: "11:00", exact: true }).click();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await page.getByRole("button", { name: SEND_HOUR }).click();
  await expect(page.getByText(SENT)).toBeVisible();
  const [b] = await must(root.from("bookings").select("booking_date, start_time, end_time, total_price"));
  expect(b).toMatchObject({ booking_date: day(4), start_time: "11:00:00", end_time: "12:00:00", total_price: 40 });
});

test("Π7 cancel a request that waits", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const page = await as("customer");
  await page.goto("/my-bookings");
  await press.cancel(page);
  await expect.poll(() => bookingStatus(b.id)).toBe("cancelled");
});

test("Π8 review a finished job: it shows on the profile as verified", async ({ as }) => {
  await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const page = await as("customer");
  await page.goto("/my-bookings");
  await page.getByRole("button", { name: /κριτική/i }).first().click();
  await page.getByRole("button", { name: /^5 αστέρια/ }).or(page.getByRole("radio", { name: /^5 αστέρια/ })).first().click();
  await page.locator("textarea").last().fill("Γρήγορη και καθαρή δουλειά.");
  await page.getByRole("button", { name: /Δημοσίευση/ }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("rating, type")))[0]).toEqual({ rating: 5, type: "verified" });
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await expect(page.getByText("Γρήγορη και καθαρή δουλειά.").first()).toBeVisible();
});

test("Π9 keep a professional in favourites", async ({ as }) => {
  const p = await pro("pro2");
  const page = await as("customer");
  await page.goto(`/professional/${p.slug}`);
  await page.getByRole("button", { name: "Αποθήκευση" }).first().click();
  await expect.poll(async () => (await must(root.from("favorites").select("id").eq("customer_id", await customerId("customer")))).length).toBe(1);
  await page.goto("/favorites");
  await expect(page.getByText("Ελένη").first()).toBeVisible();
});

for (const width of [390, 1280])
  test(`Π49 a professional keeps another one, and finds them again from the menu, at ${width}`, async ({ as }) => {
    const { id, slug } = await pro("pro2");
    const page = await as("pro");
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/professional/${slug}`);
    await page.getByRole("button", { name: "Αποθήκευση" }).first().click();
    await expect.poll(async () => (await must(root.from("favorites").select("professional_id"))).map((f) => f.professional_id)).toEqual([id]);
    await page.getByRole("button", { name: width < 768 ? /Άνοιγμα μενού/i : /^[Α-ΩA-Z]{1,2}$/ }).first().click();
    await page.getByRole(width < 768 ? "link" : "menuitem", { name: /^(Αγαπημένα|Αποθηκευμένοι)$/ }).click();
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(page.locator("main").getByText("Ελένη").first()).toBeVisible();
    await page.getByRole("button", { name: /^Αφαίρεση.*Ελένη/ }).click();
    await expect(page.locator("main").getByText("Ελένη")).toHaveCount(0);
  });
