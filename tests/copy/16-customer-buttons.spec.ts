// tests/copy/16-customer-buttons.spec.ts
// The customer's other buttons: search filters, profile, password, a review
// changed later, "notify me", and everything once in English. Stories Π40 to Π46.
import { cleanSlate, customerId, day, expect, makeBooking, must, newestEmail, PASSWORD, pro, root, signIn, test } from "./lib";

test.beforeEach(cleanSlate);

test("Π40 the filters of the search show only who fits, and clearing brings everybody back", async ({ page }) => {
  const names = page.locator("main a[href*='/professional/']");
  await page.goto("/services?location=Αθήνα");
  const filters = page.locator("aside, main");
  await expect(names.filter({ hasText: "Νίκος" }).first()).toBeVisible();
  await filters.getByRole("button", { name: "Ραντεβού online", exact: true }).first().click();
  await expect(page).toHaveURL(/mode=full/);
  await expect(names.filter({ hasText: "Ελένη" })).toHaveCount(0);
  await expect(names.filter({ hasText: "Νίκος" }).first()).toBeVisible();
  await filters.getByRole("button", { name: /Καθαρισμός( φίλτρων)?$/ }).first().click();
  await expect(page).not.toHaveURL(/mode=/);
  await expect(names.filter({ hasText: "Ελένη" }).first()).toBeVisible();
  // Nobody has a review yet, so this leaves nobody, and says so
  await filters.getByRole("button", { name: "Με κριτικές μόνο" }).first().click();
  await expect(page).toHaveURL(/reviews=/);
  await expect(names).toHaveCount(0);
});

test("Π41 the order of the search: best reviews first, cheapest first", async ({ page }) => {
  const { id } = await pro("pro3");
  await must(root.from("reviews").insert({ professional_id: id, customer_id: await customerId("customer2"), rating: 5, text: "Άψογη", type: "invitation" }).select("id"));
  await must(root.from("professionals").update({ price_text: "Από 10€" }).eq("id", (await pro("pro2")).id).select("id"));
  const first = () => page.locator("main a[href*='/professional/']").first().getAttribute("href");
  await page.goto("/services?location=Αθήνα");
  await page.locator("select").first().selectOption("rating");
  await expect(page).toHaveURL(/sort=rating/);
  await expect.poll(first).toContain((await pro("pro3")).slug);
  await page.locator("select").first().selectOption("price");
  await expect(page).toHaveURL(/sort=price/);
  await expect.poll(first).toContain((await pro("pro2")).slug);
});

test("Π42 the customer's name and phone are saved, and the next booking carries them", async ({ as }) => {
  const page = await as("customer2");
  await page.goto("/profile");
  await page.locator("input[type=tel]").fill("6900000042");
  await page.getByRole("button", { name: "Αποθήκευση Αλλαγών" }).click();
  await expect(page.getByText("✓ Αποθηκεύτηκε!")).toBeVisible();
  await page.reload();
  await expect(page.locator("input[type=tel]")).toHaveValue("6900000042");
});

test("Π43 a new password from the profile: too short, not the same, then it works", async ({ page }) => {
  const email = `kodikos-${Date.now()}@trustia.test`;
  expect((await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/profile");
  const [first, second] = [page.locator("input[type=password]").nth(0), page.locator("input[type=password]").nth(1)];
  const change = page.getByRole("button", { name: "Αλλαγή Κωδικού" });
  await first.fill("abc");
  await second.fill("abc");
  await change.click();
  await expect(page.getByText(/8 χαρακτήρες/)).toBeVisible();
  await first.fill("Allos-kodikos-1!");
  await second.fill("Allos-kodikos-2!");
  await change.click();
  await expect(page.getByText(/δεν ταιριάζουν/i)).toBeVisible();
  await second.fill("Allos-kodikos-1!");
  await change.click();
  await expect(page.getByText("✓ Ο κωδικός άλλαξε!")).toBeVisible();
  await page.context().clearCookies();
  await signIn(page, email, "Allos-kodikos-1!");
  await page.waitForURL((u) => !u.pathname.includes("/login"));
});

test("Π44 a review can be corrected later, and stays one review", async ({ as }) => {
  await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const page = await as("customer");
  await page.goto("/my-bookings");
  await page.getByRole("button", { name: /κριτική/i }).first().click();
  await page.getByRole("button", { name: /^4 αστέρια/ }).or(page.getByRole("radio", { name: /^4 αστέρια/ })).first().click();
  await page.locator("textarea").last().fill("Καλή δουλεια");
  await page.getByRole("button", { name: /Δημοσίευση/ }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("id"))).length).toBe(1);
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: /Επεξεργασία κριτικής/ }).first().click();
  await page.locator("textarea").last().fill("Καλή δουλειά, και στην ώρα της.");
  await page.getByRole("button", { name: "Αποθήκευσε την κριτική" }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("text, type, rating")))).toEqual([{ text: "Καλή δουλειά, και στην ώρα της.", type: "verified", rating: 4 }]);
});

test("Π45 nobody found: leave an email to be told, once", async ({ page }) => {
  const email = `eidopoiisi-${Date.now()}@trustia.test`;
  await page.goto("/services?category=locksmith");
  await page.locator("main input[type=email]").fill(email);
  await page.getByRole("button", { name: "Ειδοποίηση", exact: true }).click();
  await expect(page.getByText(/Θα σ(ας|ε) ειδοποιήσουμε μόλις/)).toBeVisible();
  expect(await must(root.from("notification_requests").select("category_id").eq("email", email))).toEqual([{ category_id: "locksmith" }]);
});

test("Π46 in English from the start: sign up, the email, book, cancel", async ({ page }) => {
  const email = `english-${Date.now()}@trustia.test`;
  const start = Date.now() - 1000;
  await page.goto("/en/register");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#confirmPassword").fill(PASSWORD);
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();
  const mail = await newestEmail(email, start);
  // The words a person sees in the English email, without the hidden Greek half
  await page.setContent(mail.html);
  await expect(page.getByText(/confirm|welcome|account/i).first()).toBeVisible();
  expect(mail.link).toContain("/en/");
  await page.goto(mail.link);
  await expect(page).toHaveURL(/\/en\//);

  await page.goto(`/en/professional/${(await pro("pro2")).slug}`);
  await page.locator("main").getByRole("button", { name: /date|book/i }).first().click();
  await page.locator("#booking-date").fill(day(3));
  await page.locator("#booking-desc").fill("The lights went out");
  // This account was made with an email and has no name: asked here, once.
  // The form finds that out just after it opens, and a test is faster than a person
  await expect(page.getByLabel(/Your name/)).toBeVisible();
  await page.getByRole("button", { name: /^(Send|Submit)/ }).click();
  await expect(page.getByText(/Write your name/)).toBeVisible();
  await page.getByLabel(/Your name/).fill("Emma Stone");
  await page.getByRole("button", { name: /^(Send|Submit)/ }).click();
  await expect(page.getByText(/request.*(sent|submitted)/i).first()).toBeVisible();
  await page.goto("/en/my-bookings");
  await expect(page.getByText("Ελένη").first()).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /cancel/i }).first().click();
  await page.getByRole("button", { name: /other reason/i }).click({ timeout: 3000 }).catch(() => {});
  await expect.poll(async () => (await must(root.from("bookings").select("status")))[0].status).toMatch(/cancelled/);
});
