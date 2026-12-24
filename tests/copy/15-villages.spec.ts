// =============================================================
// tests/copy/15-villages.spec.ts
// =============================================================
// Χωριά που δεν είναι στη λίστα μας: who comes up there, "near me", what
// the professional reads, and the village as a request to the admin.
// Τριάδι (gn-734030) is 2.5 km from Θέρμη and 4.6 from Πανόραμα, and
// no area of ours. Two people are based in Athens, so only their areas count.
// =============================================================

import { cleanSlate, customerId, day, dbAs, expect, makeBooking, must, pro, root, SENT, test, visitor, type Person } from "./lib";

const TRIADI = { id: 734030, place: "gn-734030", lat: 40.5466, lng: 23.049 };
const inTriadi = `/services?category=electrician&location=${encodeURIComponent("Τριάδι, Δήμος Θέρμης")}&placeId=${TRIADI.place}&lat=${TRIADI.lat}&lng=${TRIADI.lng}`;

const choose = async (person: Person, areas: string[]) => {
  const { id } = await pro(person);
  await must(root.from("professional_areas").delete().eq("professional_id", id).select("area_id"));
  if (areas.length > 0) await must(root.from("professional_areas").insert(areas.map((area_id) => ({ professional_id: id, area_id }))).select("area_id"));
};
const clean = async () => {
  for (const person of ["pro", "pro2"] as const) await choose(person, []);
  await must(root.from("missing_places").delete().gt("settlement_id", 0).select("settlement_id"));
  await must(root.from("service_areas").delete().like("id", "gn-%").select("id"));
  await must(root.from("platform_settings").update({ value: 10 }).eq("key", "near_areas_km").select("key"));
};
test.beforeEach(clean);
test.afterAll(clean);

test("Ψ1 βρίσκω κάθε χωριό, με τον δήμο δίπλα, και η σελίδα δεν κουβαλά τη λίστα", async ({ page, request }) => {
  const ask = async (q: string) => (await (await request.get(`/api/villages?q=${encodeURIComponent(q)}`)).json()).places as { id: string; name: string; where: string }[];
  for (const typed of ["Τριάδι", "τριαδι", "triadi", "TRIADH", "τριάδι θέρμης"]) expect((await ask(typed)).map((p) => p.id), typed).toContain(TRIADI.place);
  const many = await ask("Άγιος Γεώργιος");
  expect(new Set(many.map((p) => p.where)).size, "each with its municipality").toBeGreaterThan(5);
  expect((await ask("ταγαράδες")).map((p) => p.id), "ours, and not twice").toEqual(["own-tagarades"]);
  expect(await ask("x".repeat(500))).toEqual([]);
  expect(await ask("6912345678")).toEqual([]);

  let bytes = 0;
  page.on("response", async (r) => { if (r.url().includes("/_next/") && (await r.text().catch(() => "")).includes("734030|")) bytes++; });
  await page.goto("/");
  const field = page.locator("[data-location-autocomplete] input").first();
  await field.fill("τριάδι");
  await page.getByRole("option", { name: /Τριάδι.*Δήμος Θέρμης/ }).click();
  await expect(field).toHaveValue("Τριάδι, Δήμος Θέρμης");
  await page.waitForLoadState("networkidle");
  expect(bytes, "the list must stay on the server").toBe(0);
});

test("Ψ2 πρώτα ο πιο κοντινός, με την απόσταση, και κανείς πέρα από το όριο", async ({ page }) => {
  await choose("pro", ["panorama", "kifisia"]);
  await choose("pro2", ["thermi"]);
  const [far, near] = [await pro("pro"), await pro("pro2")];
  await must(root.from("professionals").update({ category_id: "electrician" }).eq("id", far.id).select("id"));
  try {
    await page.goto(inTriadi);
    const cards = page.locator("article", { hasText: "Πάει ως" });
    await expect(cards).toHaveCount(2);
    const km = (await cards.allInnerTexts()).map((text) => Number(text.match(/(\d+) χλμ/)![1]));
    expect(km[0]).toBeLessThanOrEqual(km[1]);
    expect(Math.max(...km)).toBeLessThanOrEqual(10);
    await expect(page.locator("article", { has: page.locator(`a[href*="${near.slug}"]`) })).toContainText("Πάει ως: Θέρμη");

    // The admin's limit
    await must(root.from("platform_settings").update({ value: 1 }).eq("key", "near_areas_km").select("key"));
    await page.goto(inTriadi);
    await expect(cards).toHaveCount(0);
    await must(root.from("platform_settings").update({ value: 10 }).eq("key", "near_areas_km").select("key"));

    // Whoever chose the village itself goes first, whatever the distance of the others
    await must(root.from("service_areas").insert({ id: TRIADI.place, region: "thessaloniki", side: "thermi-choria", lat: TRIADI.lat, lng: TRIADI.lng, name: "Τριάδι", place: "Δήμος Θέρμης" }).select("id"));
    await choose("pro", [TRIADI.place]);
    await page.goto(inTriadi);
    await expect(page.locator('a[href*="/professional/"]').first()).toHaveAttribute("href", new RegExp(far.slug!));
    await expect(page.locator("article").first()).toContainText("Έρχεται στην περιοχή σου");
  } finally {
    await must(root.from("professionals").update({ category_id: far.category_id }).eq("id", far.id).select("id"));
  }
});

test("Ψ3 περιοχή της λίστας: όσοι πάνε κοντά μπαίνουν χωριστά, και στην Κηφισιά δεν βγαίνει ο Πειραιάς", async ({ page }) => {
  await choose("pro2", ["vasilika"]);
  const { slug } = await pro("pro2");
  await page.goto(`/services?category=electrician&location=${encodeURIComponent("Λακκιά")}`);
  await expect(page.getByRole("heading", { name: "Πηγαίνουν εδώ κοντά" })).toBeVisible();
  await expect(page.locator("article", { has: page.locator(`a[href*="${slug}"]`) })).toContainText("Πάει ως: Βασιλικά");
  await choose("pro2", ["piraeus"]);
  await page.goto(`/services?category=electrician&location=${encodeURIComponent("Κηφισιά")}`);
  await expect(page.locator("article", { has: page.locator(`a[href*="${slug}"]`), hasText: "Πάει ως" })).toHaveCount(0);
});

test("Ψ4 πολλά χωριά με το ίδιο όνομα: ρωτάμε ποιο", async ({ page }) => {
  await page.goto(`/services?category=electrician&location=${encodeURIComponent("Λάκκωμα")}`);
  await expect(page.getByText("Ποιο είναι το δικό σου;")).toBeVisible();
  await page.getByRole("link", { name: "Λάκκωμα, Δήμος Νέας Προποντίδας" }).click();
  await expect(page).toHaveURL(/placeId=gn-735490/);
  await expect(page.getByText("δεν είναι ακόμα στις περιοχές")).toBeVisible();
});

test("Ψ5 κοντά μου: ζητά άδεια μόνο όταν το πατήσω, στέλνει μόνο το χωριό, και αν πω όχι μου λέει τι να κάνω", async ({ browser }) => {
  const yes = await browser.newContext({ geolocation: { latitude: 40.546612, longitude: 23.049034 }, permissions: ["geolocation"] });
  const page = await yes.newPage();
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url() + (r.postData() ?? "")));
  await page.goto("/");
  await page.getByRole("button", { name: "Κοντά μου" }).click();
  await expect(page.locator("[data-location-autocomplete] input").first()).toHaveValue("Τριάδι, Δήμος Θέρμης");
  expect(asked.some((url) => /lat=40\.55&lng=23\.05/.test(url))).toBe(true);
  expect(asked.filter((url) => /40\.5466\d|23\.0490\d/.test(url)), "the exact position goes nowhere").toEqual([]);
  await yes.close();

  const no = await browser.newContext({ permissions: [] });
  const other = await no.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "Κοντά μου" }).click();
  await expect(other.getByText(/Γράψε το χωριό ή την περιοχή σου/)).toBeVisible();
  await no.close();
});

test("Ψ6 ο επαγγελματίας βλέπει ότι η δουλειά είναι έξω από τις περιοχές του, και πόσο", async ({ as }) => {
  await cleanSlate();
  await choose("pro", ["thermi"]);
  await choose("pro2", ["thermi"]);
  const maria = await as("customer");
  // From the results to the form: the village is already filled in
  await maria.goto(inTriadi);
  await maria.locator(`a[href*="${(await pro("pro2")).slug}"]`).click();
  await maria.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await expect(maria.getByPlaceholder("Χωριό ή περιοχή")).toHaveValue("Τριάδι, Δήμος Θέρμης");
  await maria.locator("#booking-date").fill(day(3));
  await maria.getByRole("button", { name: "Αποστολή Αιτήματος" }).click();
  await expect(maria.getByText(SENT)).toBeVisible();
  expect(await must(root.from("bookings").select("area_id"))).toEqual([{ area_id: TRIADI.place }]);

  const booking = await makeBooking("customer", "pro", { area_id: TRIADI.place });
  const nikos = await as("pro");
  await nikos.goto("/dashboard?tab=bookings");
  await expect(nikos.getByText(/Τριάδι, Δήμος Θέρμης/).first()).toContainText(/έξω από τις περιοχές σου, περίπου \d+ χλμ/);
  await nikos.goto(`/bookings/${booking.id}`);
  await expect(nikos.getByText(/έξω από τις περιοχές σου/)).toBeVisible();
  await maria.goto(`/bookings/${booking.id}`);
  await expect(maria.getByText(/Τριάδι, Δήμος Θέρμης/)).toBeVisible();
  await expect(maria.getByText(/έξω από τις περιοχές/)).toHaveCount(0);
  // Inside their areas: only the name
  await choose("pro", ["thermi", TRIADI.place]);
  await nikos.reload();
  await expect(nikos.getByText(/έξω από τις περιοχές σου/)).toHaveCount(0);
});

test("Ψ7 χωριό που λείπει: μετριέται χωρίς να λέει ποιος, και μπαίνει στις περιοχές με ένα πάτημα", async ({ page, as }) => {
  await page.goto(inTriadi);
  await expect(page.getByText("δεν είναι ακόμα στις περιοχές")).toBeVisible();
  await expect.poll(async () => (await must(root.from("missing_places").select("*"))).length).toBe(1);
  const [row] = await must(root.from("missing_places").select("*"));
  expect(Object.keys(row).sort()).toEqual(["first_at", "hidden", "last_at", "settlement_id", "times"]);
  expect(row).toMatchObject({ settlement_id: TRIADI.id, times: 1 });

  const admin = await as("admin");
  await admin.goto("/admin?tab=categories");
  await admin.getByRole("button", { name: "Πρόσθεσε: Τριάδι" }).click();
  await expect(admin.getByText("Όσα πρόσθεσες (1)")).toBeVisible();

  // A professional finds it in its place and chooses it
  const eleni = await as("pro2");
  await eleni.goto("/dashboard?tab=areas");
  await eleni.getByLabel("Βρες μια περιοχή").fill("τριαδι");
  await eleni.getByRole("button", { name: /Τριάδι/ }).click();
  await eleni.getByRole("button", { name: "Αποθήκευση Περιοχών" }).click();
  await expect(eleni.getByText("Αποθηκεύτηκε")).toBeVisible();
  await page.goto(inTriadi);
  await expect(page.getByText("δεν είναι ακόμα στις περιοχές")).toHaveCount(0);
  await expect(page.locator("article", { has: page.locator(`a[href*="${(await pro("pro2")).slug}"]`) })).toContainText("Έρχεται στην περιοχή σου");

  // Somebody has chosen it, so it does not go away by accident
  await admin.reload();
  await admin.getByText("Όσα πρόσθεσες (1)").click();
  await admin.getByRole("button", { name: "Βγάλε: Τριάδι" }).click();
  await expect(admin.getByText(/Την έχουν ήδη διαλέξει/)).toBeVisible();
});

test("Ψ8 κανείς άλλος δεν διαβάζει ή αλλάζει τη λίστα, και δεν χωρά κείμενο", async () => {
  for (const db of [visitor(), await dbAs("customer"), await dbAs("pro")]) {
    expect((await db.from("missing_places").select("*")).error).not.toBeNull();
    expect((await db.rpc("staff_add_area", { p_settlement_id: 1, p_name: "x", p_place: null, p_region: "x", p_side: null, p_lat: 1, p_lng: 1 })).error).not.toBeNull();
    expect((await db.rpc("staff_remove_area", { p_settlement_id: TRIADI.id })).error).not.toBeNull();
    expect((await db.rpc("staff_hide_missing_place", { p_settlement_id: TRIADI.id, p_hidden: true })).error).not.toBeNull();
    expect((await db.from("service_areas").insert({ id: "gn-1", region: "x", lat: 1, lng: 1 })).error).not.toBeNull();
  }
  expect((await (await dbAs("customer")).rpc("staff_missing_places")).data ?? []).toEqual([]);
  expect((await visitor().rpc("count_missing_place", { p_settlement_id: "6912345678 Μαρία" })).error).not.toBeNull();
  // New ones have a limit per hour
  for (let i = 1; i <= 55; i++) await visitor().rpc("count_missing_place", { p_settlement_id: i });
  expect((await must(root.from("missing_places").select("settlement_id"))).length).toBe(50);
  // A booking takes the id of a place, never a text
  const { error } = await root.from("bookings").update({ area_id: "Οδός Ερμού 5" }).eq("customer_id", await customerId("customer")).select("id");
  expect(error?.message ?? "no booking to change").toMatch(/area_id|no booking/);
});
