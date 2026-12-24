// Trying to break it: impatient fingers, bad internet, two people at once, nonsense
import { test, expect, SENT, SEND_HOUR, press, pro, root, must, cleanSlate, dbAs, customerId, makeBooking, bookingStatus, day } from "./lib";
import type { Page } from "@playwright/test";

test.beforeEach(cleanSlate);

async function openDateForm(page: Page) {
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await page.locator("#booking-date").fill(day(3));
}
async function openHourForm(page: Page) {
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).first().click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await page.locator("input[type=date]").fill(day(6));
  await page.getByRole("button", { name: "12:00", exact: true }).click();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
}
const count = async () => (await must(root.from("bookings").select("id"))).length;

test("Σ1 double click on send makes one booking", async ({ as }) => {
  const page = await as("customer");
  await openDateForm(page);
  await page.getByRole("button", { name: "Αποστολή Αιτήματος" }).dblclick();
  await expect(page.getByText(SENT)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await count()).toBe(1);
});

test("Σ2 two customers press for the same hour: one gets it, the other is told", async ({ as }) => {
  const one = await as("customer"), two = await as("customer2");
  await openHourForm(one);
  await openHourForm(two);
  await Promise.all([one, two].map((p) => p.getByRole("button", { name: SEND_HOUR }).click()));
  const won = (p: Page) => p.getByText(SENT);
  const lost = (p: Page) => p.getByText(/Μόλις έκλεισε κάποιος/);
  for (const p of [one, two]) await expect(won(p).or(lost(p))).toBeVisible();
  expect((await won(one).count()) + (await won(two).count())).toBe(1);
  expect(await count()).toBe(1);
});

test("Σ3 twelve requests for one hour at the same moment: one is saved", async () => {
  const people = [[await dbAs("customer"), await customerId("customer")], [await dbAs("customer2"), await customerId("customer2")]] as const;
  const { id } = await pro("pro");
  const service = await must(root.from("professional_services").select("id").eq("professional_id", id).single());
  await Promise.all(Array.from({ length: 12 }, (_, i) => {
    const [c, customer] = people[i % 2];
    return c.from("bookings").insert({ customer_id: customer, professional_id: id, booking_mode: "full", booking_date: day(7), start_time: "14:00", end_time: "15:00",
      services: [{ service_id: service.id, name: "Επίσκεψη και έλεγχος", duration: 60, price: 40 }], total_price: 40 });
  }));
  expect(await count()).toBe(1);
});

test("Σ4 the internet drops while sending: a message, nothing lost, then it works", async ({ as }) => {
  const page = await as("customer");
  await openDateForm(page);
  await page.locator("#booking-desc").fill("Χωρίς ίντερνετ");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Αποστολή Αιτήματος" }).click();
  await expect(page.getByText(SENT)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Αποστολή Αιτήματος" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator("#booking-desc")).toHaveValue("Χωρίς ίντερνετ");
  expect(await count()).toBe(0);
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Αποστολή Αιτήματος" }).click();
  await expect(page.getByText(SENT)).toBeVisible();
  expect(await count()).toBe(1);
});

test("Σ5 no internet when asking for the phone: a message, and it can be pressed again", async ({ as }) => {
  const p = await pro("pro3");
  const page = await as("customer");
  await page.goto(`/professional/${p.slug}`);
  await page.context().setOffline(true);
  const button = page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first();
  await button.click();
  await expect(button).toBeEnabled();
  await page.context().setOffline(false);
  await button.click();
  await expect(page.getByText(p.phone).first()).toBeVisible();
});

test("Σ6 the professional answers while the customer cancels: one of the two stands", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const customer = await as("customer"), boss = await as("pro2");
  await customer.goto("/my-bookings");
  await boss.goto("/dashboard?tab=bookings");
  await press.cancel(customer);
  await expect.poll(() => bookingStatus(b.id)).toBe("cancelled");
  await press.accept(boss); // an old page, still showing the button
  await boss.waitForTimeout(1500);
  expect(await bookingStatus(b.id)).toBe("cancelled");
  await expect(boss.getByText(/Application error|Internal Server Error/)).toHaveCount(0);
});

test("Σ7 nonsense in the forms is refused with words", async ({ page }) => {
  await page.goto("/register");
  await page.locator("#email").fill("δεν-είναι-email");
  await page.locator("#password").fill("1");
  await page.locator("#confirmPassword").fill("2");
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/register/);
  await expect(page.locator("form").getByText(/email|κωδικ/i).first()).toBeVisible();
});

test("Σ8 strange addresses do not break the pages", async ({ page }) => {
  for (const path of ["/services?q=%27%22%3E%3Cscript%3E&category=xxx&page=-5", "/services?lat=abc&lng=1e999&radius=NaN&sort=drop", "/professionals?page=99999999",
    "/professional/%27%20OR%201=1", "/plumber/%3Cscript%3E", "/admin?tab=%00", "/invite/xxxx", "/business/%F0%9F%98%80"]) {
    const status = (await page.goto(path))!.status();
    expect(status, path).toBeLessThan(500);
  }
});

test("Σ9 the internet drops before the last pieces of a page arrive: the page stays", async ({ as }) => {
  const page = await as("customer");
  let loaded = false;
  page.on("load", () => { loaded = true; });
  await page.route(/_next\/static\/chunks/, (r) => (loaded ? r.abort("internetdisconnected") : r.continue()));
  await page.goto(`/professional/${(await pro("pro3")).slug}`);
  await page.waitForTimeout(3000);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first()).toBeVisible();
});
