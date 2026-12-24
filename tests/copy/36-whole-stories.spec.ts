// Whole stories, with both sides on the screen: what one person does, the
// other one sees, answers, and the first one reads the answer. Nothing is
// prepared behind the scenes except the passing of a day.
import { devices, type Page } from "@playwright/test";
import { PRO_TERMS_TEXT } from "../../lib/consent";
import { test, expect, cleanSlate, day, dbAs, makeBooking, must, newestEmail, press, pro, root, watch, PASSWORD, PEOPLE, SEND_HOUR } from "./lib";

const { defaultBrowserType: _, ...iphone } = devices["iPhone 13"]; void _;
test.beforeEach(cleanSlate);

const heading = (page: Page, name: string | RegExp) => expect(page.getByRole("heading", { name })).toBeVisible();
const bell = (page: Page) => page.locator("header button[aria-label^='Ειδοποιήσεις']:visible").first();
const unread = (page: Page, n: number) => expect(bell(page)).toHaveAttribute("aria-label", n ? `Ειδοποιήσεις (${n})` : "Ειδοποιήσεις");

/** The people that a story makes go with it, so that the other stories find seven professionals */
let made: string[] = [];
test.afterEach(async () => {
  for (const email of made) {
    const { data } = await root.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email === email);
    if (!user) continue;
    const own = (await must(root.from("professionals").select("id").eq("user_id", user.id))).map((p) => p.id);
    for (const table of ["reviews", "bookings", "subscriptions"]) await must(root.from(table).delete().in("professional_id", own).select("id"));
    await must(root.from("professionals").delete().eq("user_id", user.id).select("id"));
    await root.auth.admin.deleteUser(user.id);
  }
  made = [];
});

async function signUp(page: Page, email: string) {
  made.push(email);
  const start = Date.now() - 1000;
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#confirmPassword").fill(PASSWORD);
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();
  await page.goto((await newestEmail(email, start)).link);
}

test("Ι1 a new painter and a new customer find each other: from the two sign-ups to the review", async ({ browser, baseURL, problems }) => {
  test.setTimeout(180_000);
  const phone = { ...iphone, baseURL, locale: "el-GR", timezoneId: "Europe/Athens" };
  const painter = await (await browser.newContext(phone)).newPage(), customer = await (await browser.newContext(phone)).newPage();
  watch(painter, problems); watch(customer, problems);
  const stamp = Date.now();

  await test.step("the painter fills in the form first and makes the account after it", async () => {
    await painter.goto("/register/professional");
    await painter.getByLabel("Γράψε τη δουλειά σου").fill("μπογιατζης");
    await painter.locator(".trade-grid .trade-card").first().click();
    const next = () => painter.getByRole("button", { name: "Επόμενο" }).click();
    await next();
    await painter.getByText("Ραντεβού με ημέρα").click();
    await next();
    await painter.getByLabel("Όνομα *").fill("Σάκης");
    await painter.getByLabel("Επώνυμο *").fill("Μπογιατζής");
    await painter.getByLabel("Τηλέφωνο *").fill("6900000077");
    await painter.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Θερμ");
    await painter.getByRole("option").first().click();
    await next();
    await painter.getByRole("button", { name: /Συνέχεια με λογαριασμό/ }).click();
    await painter.waitForURL(/\/register\?/);
    await signUp(painter, `sakis.${stamp}@trustia.test`);
    await painter.getByRole("link", { name: "Συνέχισε την εγγραφή σου" }).click();
    await painter.getByRole("checkbox", { name: PRO_TERMS_TEXT.el }).check();
    await painter.getByRole("button", { name: "Φτιάξε το προφίλ μου" }).click();
    await painter.waitForURL(/dashboard/);
    await heading(painter, "Γεια σου, Σάκη!");
  });

  await test.step("the customer finds the painter, signs up in the middle, and comes back to the same painter", async () => {
    await customer.goto("/");
    const fields = customer.locator("main [role=combobox]");
    await fields.nth(0).fill("ελαιοχρωμ");
    await customer.getByRole("option").first().click();
    await fields.nth(1).fill("Θέρμη");
    await customer.getByRole("option").first().click();
    await customer.getByRole("button", { name: /Αναζήτηση/ }).first().click();
    await customer.getByRole("link", { name: /Σάκης/ }).first().click();
    await customer.waitForURL(/professional\//);
    const book = customer.locator("button:visible, a:visible").filter({ hasText: /^Ραντεβού$/ }).first();
    await book.click();
    await customer.getByRole("link", { name: /Εγγραφή δωρεάν/ }).click();
    await customer.waitForURL(/register/);
    await signUp(customer, `kaiti.${stamp}@trustia.test`);
    await customer.getByRole("link", { name: "Συνέχισε από εκεί που ήσουν" }).click();
    await customer.waitForURL(/professional\/sakis/);
    await book.click();
    await customer.locator("#booking-date").fill(day(3));
    await customer.locator("#booking-desc").fill("Βάψιμο σε δυάρι");
    const send = customer.getByRole("button", { name: "Αποστολή Αιτήματος" });
    await send.click();
    await expect(customer.getByText("Γράψε το όνομά σου, για να ξέρει ο επαγγελματίας ποιος τον ζητά.")).toBeVisible();
    await customer.getByLabel("Πώς σε λένε; *").fill("Καίτη Παπά");
    await send.click();
    await expect(customer.getByText("Το αίτημα στάλθηκε!")).toBeVisible();
  });

  await test.step("the painter reads who asks, and says yes", async () => {
    await painter.goto("/dashboard?tab=bookings");
    await expect(painter.getByText("Καίτη Παπά").first()).toBeVisible();
    await expect(painter.getByText("Βάψιμο σε δυάρι")).toBeVisible();
    await press.accept(painter);
    await expect(painter.getByText("Κλεισμένο", { exact: true })).toBeVisible();
  });

  await test.step("the customer hears it from the bell, and opens the appointment with the phone", async () => {
    await customer.goto("/");
    await unread(customer, 1);
    await bell(customer).click();
    await customer.getByText("Κλείστηκε: Σάκης Μπογιατζής").click();
    await customer.waitForURL(/bookings\//);
    await heading(customer, "Το ραντεβού κλείστηκε");
    await expect(customer.getByRole("link", { name: "6900000077" })).toBeVisible();
  });

  const job = await must(root.from("bookings").select("id, customer_id").eq("customer_name", "Καίτη Παπά").single());
  await must(root.from("bookings").update({ booking_date: day(-1) }).eq("id", job.id).select("id"));

  await test.step("the day after: the painter says it is done, the customer writes, the painter reads it", async () => {
    await painter.goto(`/bookings/${job.id}`);
    await press.done(painter);
    await heading(painter, "Η δουλειά έγινε");
    await customer.goto("/my-bookings");
    await customer.getByRole("button", { name: "Γράψε κριτική" }).click();
    await customer.getByRole("button", { name: /^5 αστέρια/ }).or(customer.getByRole("radio", { name: /^5 αστέρια/ })).first().click();
    await customer.locator("textarea").last().fill("Καθαρή δουλειά, ήρθε στην ώρα του.");
    await customer.getByRole("button", { name: /Δημοσίευση/ }).click();
    await expect(customer.getByText("Η κριτική σου αποθηκεύτηκε")).toBeVisible();
    await painter.goto("/dashboard?tab=reviews");
    await expect(painter.getByText("Καθαρή δουλειά, ήρθε στην ώρα του.")).toBeVisible();
  });

  // The next booking does not ask for the name again
  expect(await must(root.from("customers").select("display_name").eq("id", job.customer_id).single())).toEqual({ display_name: "Καίτη Παπά" });
  await painter.context().close(); await customer.context().close();
});

test("Ι2 another time from both sides: everybody reads the same hours, and whose turn it is", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { description: "Κάηκε μια πρίζα" });
  const eleni = await as("pro2"), maria = await as("customer");
  const propose = async (page: Page, ahead: number, hour?: string) => {
    await page.getByRole("button", { name: /άλλη ώρα/i }).first().click();
    await page.getByLabel("Μέρα").fill(day(ahead));
    if (hour) await page.getByLabel(/^Ώρα/).fill(hour);
    await page.getByRole("button", { name: "Στείλε την πρόταση" }).click();
  };
  await eleni.goto(`/bookings/${b.id}`);
  await propose(eleni, 5, "17:00");
  await expect(eleni.getByText(/^Πρότεινες:/)).toContainText("17:00 με 19:00");
  await maria.goto(`/bookings/${b.id}`);
  await heading(maria, "Μπορείς άλλη ώρα;");
  await expect(maria.getByText(/^Νέα πρόταση:/)).toContainText("17:00 με 19:00");
  const [news] = await must(root.from("notifications").select("body").eq("kind", "time_proposed").eq("booking_id", b.id).eq("user_id", (await dbAs("customer")).uid));
  expect(news.body).toContain("άφιξη 17:00 με 19:00");
  await maria.getByRole("button", { name: "Ναι, με βολεύει" }).click();
  await heading(maria, "Το ραντεβού κλείστηκε");
  await expect(maria.getByText("Άφιξη 17:00 με 19:00")).toBeVisible();

  // Now the customer wants to move it. For her it stands, Eleni has to answer
  await propose(maria, 6);
  await expect(maria.getByText(/^Πρότεινες:/)).toBeVisible();
  await heading(maria, "Το ραντεβού κλείστηκε");
  await eleni.goto(`/bookings/${b.id}`);
  await heading(eleni, "Μπορείς άλλη ώρα;");
  await eleni.getByRole("button", { name: "Ναι, με βολεύει" }).click();
  await heading(eleni, "Το ραντεβού κλείστηκε");

  await maria.goto(`/bookings/${b.id}`);
  await press.cancel(maria);
  await heading(maria, "Το ακύρωσες");
  await eleni.goto(`/bookings/${b.id}`);
  await heading(eleni, "Το ραντεβού ακυρώθηκε");
});

test("Ι3 the bell counts only what has not been seen, and hears news without a reload", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  await makeBooking("customer2", "pro2", { booking_date: day(4) });
  const eleni = await as("pro2");
  await eleni.goto("/dashboard");
  await unread(eleni, 2);
  await eleni.goto(`/bookings/${b.id}`); // read here, so it is not news any more
  await unread(eleni, 1);
  await makeBooking("customer", "pro2", { booking_date: day(5) });
  await eleni.locator("main").getByRole("link", { name: "Οι κρατήσεις μου" }).click(); // no reload of the page
  await unread(eleni, 2);
});

test("Ι4 a booking with an hour: the hour is gone for the next customer, and comes back after a cancellation", async ({ as }) => {
  const { slug } = await pro("pro");
  const maria = await as("customer"), second = await as("customer2"), nikos = await as("pro");
  const toHours = async (page: Page) => {
    await page.goto(`/professional/${slug}`);
    await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).first().click();
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: /Επόμενο/ }).click();
    await page.locator("input[type=date]").fill(day(4));
    await expect(page.getByRole("button", { name: "12:00", exact: true })).toBeVisible();
  };
  const eleven = (page: Page) => page.getByRole("button", { name: "11:00", exact: true });
  await toHours(maria);
  await eleven(maria).click();
  await maria.getByRole("button", { name: /Επόμενο/ }).click();
  await maria.getByRole("button", { name: SEND_HOUR }).click();
  await expect.poll(async () => (await must(root.from("bookings").select("id"))).length).toBe(1);

  await toHours(second);
  await expect(eleven(second).and(second.locator(":enabled"))).toHaveCount(0);

  const [{ id }] = await must(root.from("bookings").select("id"));
  await nikos.goto("/dashboard?tab=bookings");
  await expect(nikos.getByText(/11:00/).first()).toBeVisible();
  await nikos.goto(`/bookings/${id}`);
  await press.accept(nikos);
  await heading(nikos, "Το ραντεβού κλείστηκε");
  await maria.goto(`/bookings/${id}`);
  await press.cancel(maria);
  await heading(maria, "Το ακύρωσες");
  await toHours(second);
  await expect(eleven(second)).toBeEnabled();
});

test("Ι5 a profile is stopped: what the staff, the professional and a customer with an appointment see", async ({ as }) => {
  const who = await pro("pro3");
  const b = await makeBooking("customer", "pro3", { status: "confirmed" });
  const maria = await as("customer"), boss = await as("admin"), anna = await as("pro3");
  await maria.goto(`/professional/${who.slug}`);
  await maria.getByRole("button", { name: /Αναφορά/ }).first().click();
  await maria.getByRole("dialog").getByRole("radio", { name: /Ψευδείς/ }).check();
  await maria.getByRole("dialog").getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(maria.getByText("Η αναφορά σου στάλθηκε")).toBeVisible();
  await boss.goto("/admin?tab=reports");
  await expect(boss.getByText("1 αναφορά περιμένει")).toBeVisible();

  const decide = async (status: string, more = {}) =>
    expect((await (await dbAs("admin")).rpc("staff_set_professional_status", { p_professional_id: who.id, p_status: status, ...more })).error).toBeNull();
  try {
    await decide("banned", { p_reason: "false_info", p_note: "Η άδεια έχει λήξει" });
    await anna.goto("/dashboard");
    await expect(anna.getByText("Το προφίλ σου δεν φαίνεται στο Trustia")).toBeVisible();
    await expect(anna.getByRole("heading", { name: "Το QR σου" })).toHaveCount(0); // it would open an empty page
    const [news] = await must(root.from("notifications").select("body").eq("kind", "profile_stopped").eq("user_id", who.user_id));
    expect(news.body).toContain("Η άδεια έχει λήξει. Αν πιστεύεις");
    // The appointment stands, and the customer still reads with whom
    for (const path of [`/bookings/${b.id}`, "/my-bookings"]) {
      await maria.goto(path);
      await expect(maria.locator("main").getByText("Άννα Καθαρισμού").first()).toBeVisible();
      await expect(maria.locator("main").getByRole("link", { name: "Άννα Καθαρισμού" })).toHaveCount(0);
    }
    // A stranger gets no name out of it
    expect((await (await dbAs("customer2")).rpc("my_hidden_professionals")).data).toEqual([]);
  } finally { await decide("active"); }
  await anna.goto("/dashboard");
  await expect(anna.getByText("Το προφίλ σου δεν φαίνεται στο Trustia")).toHaveCount(0);
});

test("Ι6 signing in: no internet and a failed Google sign-in say what happened, and keep the way back", async ({ page, context }) => {
  await page.goto(`/login?next=${encodeURIComponent("/my-bookings")}`);
  await page.locator("input[type=email]").fill(PEOPLE.customer.email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await context.setOffline(true);
  await page.locator("form button[type=submit]").click();
  await expect(page.locator("main").getByRole("alert")).toContainText(/σύνδεση/);
  await expect(page.getByText(/Failed to fetch/)).toHaveCount(0);
  await context.setOffline(false);

  await page.goto(`/auth/callback?error=access_denied&next=${encodeURIComponent("/my-bookings")}`);
  await expect(page).toHaveURL(/login/);
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await page.locator("input[type=email]").fill(PEOPLE.customer.email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/my-bookings/);
});

test("Ι7 a tab of the dashboard survives the sign-in", async ({ page }) => {
  await page.goto("/dashboard?tab=reviews");
  await expect(page).toHaveURL(/login/);
  await page.locator("input[type=email]").fill(PEOPLE.pro2.email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/dashboard\?tab=reviews/);
});
