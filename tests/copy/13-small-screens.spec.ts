// Nothing sticks out, is cut off, lies on something else or is too small to
// press on a small phone: 320 pixels wide, as it is and with the letters 30%
// larger. With the long names and words that Greek has. What counts as a fault:
// ./layout.ts
//
// SCREENS=all also opens every page in English and at 360, 390 and 430 pixels,
// for a change of the look of the whole site (about 3 minutes).
import type { Page } from "@playwright/test";
import { test, expect, root, must, pro, dbAs, customerId, makeBooking, cleanSlate, day, type Person } from "./lib";
import { findFaults } from "./layout";

const ALL    = process.env.SCREENS === "all";
const WIDTHS = ALL ? [320, 360, 390, 430] : [320];
const LANGS  = ALL ? ["", "/en"] : [""];

const NAME = "Αικατερίνη-Παρασκευή Οικονομοπούλου-Χατζηκωνσταντίνου";
const WORK = "Αντικατάσταση ηλεκτρομαγνητικής βαλβίδας πλυντηρίου";
const ids: Record<string, string> = {};
let before: { pro: Record<string, unknown>; customer: Record<string, unknown> };

test.beforeAll(async () => {
  await cleanSlate();
  const p = await pro("pro"), id = p.id, customer = await customerId("customer");
  before = {
    pro:      await must(root.from("professionals").select("first_name, last_name, city, bio, slug").eq("id", id).single()),
    customer: await must(root.from("customers").select("display_name").eq("id", customer).single()),
  };
  await must(root.from("professionals").update({ first_name: "Κωνσταντίνος-Αλέξανδρος", last_name: "Παπαχαραλαμπόπουλος", city: "Νέα Φιλαδέλφεια-Νέα Χαλκηδόνα", bio: "Αναλαμβάνω ηλεκτροεγκαταστάσεις και αποφράξεις. ".repeat(6) }).eq("id", id).select("id"));
  await must(root.from("customers").update({ display_name: NAME }).eq("id", customer).select("id"));
  await must(root.from("professional_services").insert({ professional_id: id, name_el: WORK, duration_minutes: 90, price: 1250.5 }).select("id"));
  await must(root.from("business_pages").delete().eq("slug", "small-screens").select("id"));
  await must(root.from("business_pages").insert({ professional_id: id, business_name: "Παπαχαραλαμπόπουλος Υδραυλικές Εγκαταστάσεις", slug: "small-screens" }).select("id"));
  const services = [{ name: WORK, price: 1250.5, duration: 90 }];
  ids.new  = (await makeBooking("customer", "pro", { booking_mode: "full", start_time: "10:00", end_time: "11:30", services, total_price: 1250.5, customer_name: NAME, description: "Δεν τρέχει ζεστό νερό στο μπάνιο. ".repeat(5) })).id;
  ids.yes  = (await makeBooking("customer", "pro", { status: "confirmed" })).id;
  ids.no   = (await makeBooking("customer", "pro2", { status: "declined" })).id;
  ids.done = (await makeBooking("customer2", "pro", { status: "completed", booking_date: day(-5) })).id;
  await must(root.from("reviews").insert({ professional_id: id, customer_id: customer, rating: 4, type: "user", text: "Εξυπηρετικότατος! ".repeat(12) }).select("id"));
  await must(root.from("favorites").insert({ customer_id: customer, professional_id: id }).select("id"));
  await must(root.from("reports").insert({ reporter_id: (await dbAs("customer")).uid, target_type: "professional", target_id: id, reason: "spam", details: "Ηλεκτροεγκαταστάτης ".repeat(8) }).select("id"));
  await must(root.from("contact_messages").insert({ name: NAME, email: "small.screens.oikonomopoulou.chatzikonstantinou@example.invalid", subject: "other", message: "Καλησπέρα σας. ".repeat(20) }).select("id"));
  ids.pro = (await pro("pro")).slug; ids.pro2 = (await pro("pro2")).slug; ids.pro3 = (await pro("pro3")).slug;
});
test.afterAll(async () => {
  const { id } = await pro("pro");
  await cleanSlate();
  await root.from("professionals").update(before.pro).eq("id", id);
  await root.from("customers").update(before.customer).eq("id", await customerId("customer"));
  await root.from("professional_services").delete().eq("professional_id", id).eq("name_el", WORK);
  await root.from("business_pages").delete().eq("slug", "small-screens");
  await root.from("contact_messages").delete().like("email", "small.screens.%");
});

/** The faults of what is on the screen now, for every width, with normal and with large letters */
async function look(page: Page, where: string, found: string[]) {
  for (const large of [false, true]) {
    await page.evaluate((on) => { document.documentElement.style.fontSize = on ? "130%" : ""; }, large);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      for (const f of await findFaults(page))
        found.push(`${where} (${width}${large ? ", large letters" : ""}): ${f.kind} ${f.by}, ${f.what}, "${f.text}"`);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({ width: 320, height: 800 });
}

/** Opens a page and scrolls through it, so that what appears on the way is there */
async function open(page: Page, path: string) {
  await page.context().addCookies([{ name: "trustia_lang", value: path.startsWith("/en") ? "en" : "el", url: test.info().project.use.baseURL! }]);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
    scrollTo(0, 0);
  });
}

const PAGES: [string, Person | null, () => string[]][] = [
  ["a visitor", null, () => ["/", "/services", "/services?category=plumber", "/services?category=locksmith&location=Πανόραμα", "/services?q=zzzz", "/plumber/athens-kentro",
    `/professional/${ids.pro}`, `/professional/${ids.pro2}`, `/professional/${ids.pro3}`, "/business/small-screens",
    "/how-it-works", "/professionals", "/professionals/pricing", "/reviews-policy", "/contact", "/privacy", "/terms", "/cookies",
    "/login", "/register", "/register/professional", "/auth/reset-password", "/auth/confirm", "/invite/nothing", "/stop/nothing", "/nothing-here"]],
  ["a customer", "customer", () => ["/my-bookings", `/bookings/${ids.new}`, `/bookings/${ids.yes}`, `/bookings/${ids.no}`, "/favorites", "/profile"]],
  ["a professional", "pro", () => ["overview", "profile", "bookings", "reviews", "availability", "areas", "business", "referrals", "subscription"].map((t) => `/dashboard?tab=${t}`).concat("/dashboard/card", `/bookings/${ids.new}`)],
  ["the admin", "admin", () => ["overview", "inbox", "professionals", "categories", "reports", "announcements", "appearance", "settings", "staff", "history"].map((t) => `/admin?tab=${t}`)],
];
for (const [who, person, paths] of PAGES)
  test(`Χ40 every page of ${who} fits a small phone`, async ({ page: mine, as }) => {
    test.setTimeout(ALL ? 900_000 : 240_000);
    const page = person ? await as(person) : mine;
    const found: string[] = [];
    for (const lang of LANGS) for (const path of paths()) {
      await open(page, lang + path);
      await look(page, lang + path, found);
    }
    expect(found).toEqual([]);
  });

test("Χ41 so do the menu and the windows that open", async ({ as }) => {
  test.setTimeout(ALL ? 600_000 : 180_000);
  const page = await as("customer"), found: string[] = [];
  const press = (name: RegExp | string) => page.getByRole("button", { name }).filter({ visible: true }).first().click();

  await open(page, "/contact");
  await press("Άνοιγμα μενού");
  await page.waitForTimeout(400); // it slides in
  await look(page, "the menu", found);

  // The three ways to book
  for (const [slug, name] of [[ids.pro, "pro"], [ids.pro2, "pro2"], [ids.pro3, "pro3"]]) {
    await open(page, `/professional/${slug}`);
    const book = page.getByRole("button", { name: "Ραντεβού", exact: true }).filter({ visible: true });
    if (name !== "pro3") await book.first().click(); // pro3 takes only phone calls
    for (const service of await page.locator("label input[type=checkbox]").all()) if (await service.isVisible()) await service.check();
    await look(page, `booking with ${name}`, found);
  }
  await open(page, `/professional/${ids.pro}`);
  await press(/Αναφορά/);
  await look(page, "the report window", found);
  await open(page, `/professional/${ids.pro3}`);
  await press(/κριτική/i);
  await look(page, "the review window", found);

  expect(found).toEqual([]);
});
