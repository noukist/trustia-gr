// tests/copy/14-dashboard.spec.ts
// The buttons of the professional's dashboard, tab by tab: what is saved, and
// what visitors then see. Stories Κ1 to Κ12. The bookings tab is in 03 and 11.
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { cleanSlate, customerId, day, dbAs, expect, makeBooking, must, pro, root, test, sawPhone } from "./lib";

const PHOTO = join(__dirname, "..", "..", "public", "brand", "app-512.png");
const slots = async () => must(root.from("availability_slots").select("day_of_week, start_time, end_time, is_blocked, blocked_date")
  .eq("professional_id", (await pro("pro")).id).order("day_of_week"));
let before: Record<string, unknown>[] = [];

test.beforeEach(cleanSlate);
test.beforeAll(async () => { before = await must(root.from("availability_slots").select("*").eq("professional_id", (await pro("pro")).id)); });
test.afterAll(async () => {
  const { id } = await pro("pro");
  await must(root.from("availability_slots").delete().eq("professional_id", id).select("id"));
  await must(root.from("availability_slots").insert(before).select("id"));
});

test("Κ1 working hours: change a day, close another, add a day off; the customer sees only the free hours", async ({ as }) => {
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=availability");
  const monday = nikos.getByRole("switch", { name: /Δευτέρα/ });
  await expect(monday).toBeVisible();
  const times = nikos.locator("input[type=time]");
  await times.nth(0).fill("10:00");
  await times.nth(1).fill("12:00");
  await nikos.getByRole("switch", { name: /Κυριακή/ }).click();
  const off = day(5);
  await nikos.locator("input[type=date]").fill(off);
  await nikos.getByRole("button", { name: "Προσθήκη", exact: true }).click();
  await nikos.getByRole("button", { name: "Αποθήκευση Προγράμματος" }).click();
  await expect(nikos.getByText("Αποθηκεύτηκε!")).toBeVisible();

  const saved = await slots();
  expect(saved.filter((s) => s.day_of_week === 1)).toMatchObject([{ start_time: "10:00:00", end_time: "12:00:00" }]);
  expect(saved.some((s) => s.day_of_week === 0)).toBe(false);
  expect(saved.filter((s) => s.is_blocked).map((s) => s.blocked_date)).toEqual([off]);

  await nikos.reload();
  await expect(nikos.getByRole("switch", { name: /Κυριακή/ })).toHaveAttribute("aria-checked", "false");
  await expect(times.nth(0)).toHaveValue("10:00");

  // Whoever writes to the database directly cannot book the day off either
  const { id } = await pro("pro");
  const { error } = await (await dbAs("customer")).from("bookings").insert({
    customer_id: await customerId("customer"), professional_id: id, customer_name: "x", booking_date: off, start_time: "11:00", end_time: "12:00", booking_mode: "full", status: "pending" });
  expect(error, "a booking on a day off").not.toBeNull();
});

test("Κ2 working hours are never lost: not when saving fails, not when they did not load", async ({ as }) => {
  const { length } = await slots();
  expect(length).toBeGreaterThan(0);
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=availability");
  await expect(nikos.getByRole("switch", { name: /Δευτέρα/ })).toBeVisible();
  // The internet drops between two steps of the saving
  await nikos.route("**/rest/v1/**availability**", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await nikos.getByRole("button", { name: "Αποθήκευση Προγράμματος" }).click();
  await expect(nikos.getByRole("button", { name: "Αποθήκευση Προγράμματος" })).toBeEnabled();
  expect(await slots(), "the hours after a saving that failed").toHaveLength(length);
  await nikos.unroute("**/rest/v1/**availability**");

  await nikos.route("**/rest/v1/availability_slots?select**", (r) => r.abort());
  await nikos.reload();
  await expect(nikos.getByText("Δεν μπορέσαμε να φορτώσουμε το πρόγραμμά σου")).toBeVisible({ timeout: 20_000 });
  await expect(nikos.getByRole("button", { name: "Αποθήκευση Προγράμματος" })).toHaveCount(0);
});

test("Κ3 hours that make no sense are not thrown away in silence", async ({ as }) => {
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=availability");
  const times = nikos.locator("input[type=time]");
  await times.nth(0).fill("18:00");
  await times.nth(1).fill("09:00");
  await expect(nikos.getByText("Η ώρα λήξης πρέπει να είναι μεταγενέστερη")).toBeVisible();
  const { length } = await slots();
  await nikos.getByRole("button", { name: "Αποθήκευση Προγράμματος" }).click();
  await expect(nikos.getByText("Αποθηκεύτηκε!")).toHaveCount(0);
  await expect(nikos.getByText(/Διόρθωσε/)).toBeVisible();
  expect(await slots()).toHaveLength(length);
});

test("Κ4 areas: choose one, a whole side, none; the search follows", async ({ as }) => {
  const { id } = await pro("pro");
  const chosen = async () => (await must(root.from("professional_areas").select("area_id").eq("professional_id", id))).length;
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=areas");
  const save = nikos.getByRole("button", { name: "Αποθήκευση Περιοχών" });
  const pagkrati = nikos.getByRole("button", { name: /Παγκράτι/ }).first();
  await nikos.getByLabel("Βρες μια περιοχή").fill("Παγκράτι");
  await pagkrati.click();
  await save.click();
  await expect(nikos.getByText("Αποθηκεύτηκε!")).toBeVisible();
  expect(await chosen()).toBe(1);
  await nikos.reload();
  const side = nikos.getByRole("checkbox", { name: /Κεντρική Αθήνα/ });
  await expect(side).toHaveAttribute("aria-checked", "mixed");
  await side.click();
  await save.click();
  await expect.poll(chosen).toBeGreaterThan(5);
  await side.click();
  await expect(side).toHaveAttribute("aria-checked", "false");
  await save.click();
  await expect.poll(chosen).toBe(0);
});

test("Κ5 photos: one, a caption that fails first, a before and after; the profile shows them", async ({ as, page }) => {
  const { id, slug } = await pro("pro");
  const photos = async () => must(root.from("portfolio_photos").select("caption, is_before_after, photo_url").eq("professional_id", id).is("deleted_at", null).order("sort_order"));
  await must(root.from("portfolio_photos").delete().eq("professional_id", id).select("id"));
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=profile");
  const picker = nikos.waitForEvent("filechooser");
  await nikos.getByRole("button", { name: "Ανέβασε φωτογραφία" }).click();
  await (await picker).setFiles(PHOTO);
  await expect(nikos.getByText("1 / 20 φωτογραφίες")).toBeVisible();

  await nikos.getByText("Προσθήκη λεζάντας…").click();
  // First without internet: it must say so, and keep what was typed
  await nikos.route("**/rest/v1/portfolio_photos**", (r) => (r.request().method() === "PATCH" ? r.abort() : r.continue()));
  const caption = nikos.locator("input[placeholder='Προσθήκη λεζάντας…']");
  await caption.fill("Βρύση κουζίνας");
  await caption.press("Enter");
  await expect(nikos.getByText("Η λεζάντα δεν αποθηκεύτηκε")).toBeVisible({ timeout: 20_000 });
  await expect(caption).toHaveValue("Βρύση κουζίνας");
  await nikos.unroute("**/rest/v1/portfolio_photos**");
  await caption.press("Enter");
  await expect.poll(async () => (await photos())[0].caption).toBe("Βρύση κουζίνας");

  await nikos.getByRole("button", { name: "Πριν και μετά" }).click();
  await nikos.getByLabel("Φωτογραφία: Πριν").setInputFiles(PHOTO);
  await nikos.getByLabel("Φωτογραφία: Μετά").setInputFiles(PHOTO);
  await nikos.locator(".baf-row button").first().click();
  await expect(nikos.getByText("2 / 20 φωτογραφίες")).toBeVisible();
  expect((await photos()).map((p) => p.is_before_after)).toEqual([false, true]);

  await page.goto(`/professional/${slug}`);
  await expect(page.getByText("Βρύση κουζίνας").first()).toBeVisible();
  expect((await page.request.get((await photos())[0].photo_url)).ok()).toBe(true);
});

test("Κ6 business page: cover, logo and a colleague, seen by visitors; leaving a colleague out removes them", async ({ as, page }) => {
  const { id } = await pro("pro2");
  await must(root.from("business_pages").delete().eq("professional_id", id).select("id"));
  const eleni = await as("pro2");
  await eleni.goto("/dashboard?tab=business");
  await eleni.getByPlaceholder("π.χ. Κομμωτήριο Αθηνά").fill("Ρεύμα Δοκιμή");
  await eleni.locator("textarea").fill("Ηλεκτρολογικά για σπίτια.");
  await eleni.locator("input[type=file]").nth(0).setInputFiles(PHOTO);
  await eleni.locator("input[type=file]").nth(1).setInputFiles(PHOTO);
  await eleni.getByRole("button", { name: "Προσθήκη μέλους" }).click();
  await eleni.getByPlaceholder("Όνομα", { exact: true }).fill("Κώστας Βοηθός");
  await eleni.getByPlaceholder(/Ρόλος/).fill("Ηλεκτρολόγος");
  await eleni.getByRole("button", { name: "Αποθήκευση", exact: true }).click();
  await expect(eleni.getByText("Αποθηκεύτηκε!")).toBeVisible();
  const row = (await must(root.from("business_pages").select("slug, cover_url, logo_url").eq("professional_id", id)))[0];
  expect(row.cover_url && row.logo_url).toBeTruthy();
  await page.goto(`/business/${row.slug}`);
  await expect(page.getByText("Κώστας Βοηθός")).toBeVisible();
  await expect(page.getByText("Ηλεκτρολογικά για σπίτια.").first()).toBeVisible();

  await eleni.reload();
  const colleague = eleni.getByPlaceholder("Όνομα", { exact: true });
  await expect(colleague).toHaveValue("Κώστας Βοηθός");
  await colleague.locator("xpath=../following-sibling::button").click();
  await eleni.getByRole("button", { name: "Αποθήκευση", exact: true }).click();
  await expect(eleni.getByText("Αποθηκεύτηκε!")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Κώστας Βοηθός")).toHaveCount(0);
});

test("Κ7 profile: photo, phone and price are saved and stay", async ({ as }) => {
  const nikos = await as("pro");
  const { phone } = await pro("pro");
  await nikos.goto("/dashboard?tab=profile");
  await nikos.locator("input[type=file]").first().setInputFiles(PHOTO);
  await nikos.getByLabel(/^Τηλέφωνο/).fill("2100000099");
  await nikos.getByLabel(/Τιμή υπηρεσίας/).fill("Από 35€");
  await nikos.getByRole("button", { name: "Αποθήκευση Αλλαγών" }).click();
  await expect.poll(async () => (await must(root.from("professionals").select("phone, price_text").eq("id", (await pro("pro")).id).single())))
    .toEqual({ phone: "2100000099", price_text: "Από 35€" });
  await nikos.reload();
  await expect(nikos.getByLabel(/^Τηλέφωνο/)).toHaveValue("2100000099");
  await must(root.from("professionals").update({ phone, price_text: "Από 30€" }).eq("id", (await pro("pro")).id).select("id"));
});

test("Κ13 holidays that end before they start: one clear sentence, nothing saved until they are right", async ({ as }) => {
  const { id } = await pro("pro");
  const dates = async () => (await must(root.from("professionals").select("vacation_start, vacation_end").eq("id", id)))[0];
  const old = await dates();
  try {
    const nikos = await as("pro");
    await nikos.goto("/dashboard?tab=profile");
    await nikos.locator("#vacation_start").fill(day(20));
    await nikos.locator("#vacation_end").fill(day(10));
    const save = nikos.getByRole("button", { name: "Αποθήκευση Αλλαγών" });
    await save.click();
    const message = nikos.getByText("Οι διακοπές τελειώνουν πριν αρχίσουν");
    await expect(message).toBeVisible();
    await expect(nikos.locator("#vacation_end")).toBeFocused();
    expect(await dates()).toEqual(old);

    await nikos.locator("#vacation_start").fill(day(5)); // the other date puts it right too
    await expect(message).toHaveCount(0);
    await save.click();
    await expect.poll(dates).toEqual({ vacation_start: day(5), vacation_end: day(10) });
  } finally {
    await must(root.from("professionals").update(old).eq("id", id).select("id"));
  }
});

test("Κ8 a service: change it, change your mind, delete it; the visitor follows", async ({ as, page }) => {
  const { id, slug } = await pro("pro");
  await must(root.from("professional_services").insert({ professional_id: id, name_el: "Δοκιμαστική υπηρεσία", duration_minutes: 30, price: 15 }).select("id"));
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=profile");
  const row = nikos.locator("div").filter({ hasText: "Δοκιμαστική υπηρεσία" }).filter({ has: nikos.getByRole("button", { name: "Επεξεργασία" }) }).last();
  await row.getByRole("button", { name: "Διαγραφή" }).click();
  await nikos.getByRole("button", { name: "Ακύρωση", exact: true }).last().click();
  await row.getByRole("button", { name: "Διαγραφή" }).click();
  await expect(nikos.getByText("Διαγραφή υπηρεσίας;")).toBeVisible();
  await nikos.getByText("Διαγραφή υπηρεσίας;").locator("xpath=..").getByRole("button", { name: "Διαγραφή" }).click();
  await expect(nikos.getByText("Δοκιμαστική υπηρεσία")).toHaveCount(0);
  await page.goto(`/professional/${slug}`);
  await expect(page.getByText("Δοκιμαστική υπηρεσία")).toHaveCount(0);
});

test("Κ9 licence: declared, then checked by the admin", async ({ as }) => {
  const { id } = await pro("pro2");
  await must(root.from("professional_licences").delete().eq("professional_id", id).select("professional_id"));
  const eleni = await as("pro2");
  await eleni.goto("/dashboard?tab=profile");
  await eleni.locator("#licence-number").fill("ΗΛ-12345");
  await eleni.locator("#licence-issuer").fill("Περιφέρεια Αττικής");
  await eleni.getByRole("button", { name: "Αποθήκευση άδειας" }).click();
  await expect(eleni.getByText("Δηλώθηκε και περιμένει έλεγχο.")).toBeVisible();
  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  await admin.getByRole("button", { name: /Η άδεια ελέγχθηκε: Ελένη/ }).click();
  await expect(admin.getByRole("button", { name: /Η άδεια ελέγχθηκε: Ελένη/ })).toHaveCount(0);
  await eleni.reload();
  await expect(eleni.getByText(/^Ελέγχθηκε/)).toBeVisible();
});

test("Κ10 answer a review in public, change the answer, take it back", async ({ as, page }) => {
  const job = await makeBooking("customer", "pro", { booking_date: day(-2), status: "completed" });
  const { id, slug } = await pro("pro");
  await must(root.from("reviews").insert({ booking_id: job.id, professional_id: id, customer_id: await customerId("customer"), rating: 4, text: "Καλή δουλειά", type: "verified" }).select("id"));
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=reviews");
  await nikos.getByRole("button", { name: "Απάντησε δημόσια" }).click();
  await nikos.locator("form textarea").fill("Ευχαριστώ πολύ!");
  await nikos.getByRole("button", { name: "Δημοσίευση" }).click();
  await expect(nikos.getByText("Η απάντησή σου φαίνεται στο προφίλ σου.")).toBeVisible();
  await page.goto(`/professional/${slug}`);
  await expect(page.getByText("Ευχαριστώ πολύ!")).toBeVisible();
  await nikos.getByRole("button", { name: "Αφαίρεση" }).click();
  await expect(nikos.getByRole("button", { name: "Απάντησε δημόσια" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Ευχαριστώ πολύ!")).toHaveCount(0);
});

test("Κ11 ask for a review with a QR: the code opens the page, and alone it is not enough", async ({ as }) => {
  const { id, slug } = await pro("pro3");
  await must(root.from("person_events").delete().eq("professional_id", id).select("id"));
  const anna = await as("pro3");
  await anna.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await anna.goto("/dashboard?tab=reviews");
  const box = anna.getByRole("region", { name: "Τελείωσες μια δουλειά; Ζήτα κριτική" });
  await expect(box.getByText(/Γράφει όποιος άνοιξε το τηλέφωνό σου/)).toBeVisible();
  await box.getByRole("button", { name: "Αντιγραφή" }).click();
  expect(await anna.evaluate(() => navigator.clipboard.readText())).toContain(`/professional/${slug}?review=1`);
  // Whoever scans it without a call or an appointment here reads what to do first
  const maria = await as("customer");
  await maria.goto(`/professional/${slug}?review=1`);
  await expect(maria.getByText(/Για να γράψεις κριτική, άνοιξε πρώτα εδώ το τηλέφωνο/)).toBeVisible();
  await expect(maria.getByRole("dialog", { name: "Γράψε κριτική" })).toHaveCount(0);
  // After opening the number, the same code opens the window
  await sawPhone("customer", "pro3");
  await maria.reload();
  await expect(maria.getByRole("dialog", { name: "Γράψε κριτική" })).toBeVisible();
});

test("Κ12 the plan can be changed, the referral link copied, the cards printed", async ({ as }) => {
  const nikos = await as("pro");
  await nikos.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await nikos.goto("/dashboard?tab=subscription");
  // Again if the first press comes before the page is ready
  const other = nikos.getByRole("button", { name: "Επιλογή αυτού του πλάνου" });
  await expect(async () => {
    await nikos.locator("input[name=subscription-plan]:not(:checked)").first().click();
    await expect(other).toBeVisible({ timeout: 1000 });
  }).toPass();
  await other.click();
  await expect(nikos.getByRole("button", { name: "Επιλογή αυτού του πλάνου" })).toHaveCount(0);
  await nikos.getByRole("button", { name: "Συνέχεια" }).click();
  await expect(nikos.getByText(/demo/i).first()).toBeVisible();

  await nikos.goto("/dashboard?tab=referrals");
  await nikos.getByRole("button", { name: "Αντιγραφή" }).click();
  await expect(nikos.getByText("Αντιγράφηκε!")).toBeVisible();
  expect(await nikos.evaluate(() => navigator.clipboard.readText())).toMatch(/\/register\/professional\?ref=/);

  await nikos.goto("/dashboard/card");
  await expect(nikos.getByRole("button", { name: "Εκτύπωση ή PDF" })).toBeVisible();
});
