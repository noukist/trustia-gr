// =============================================================
// tests/copy/14-areas.spec.ts
// =============================================================
// Πού πηγαίνει ο κάθε επαγγελματίας: the sides and areas of
// lib/regions.ts, the picker, and everything that must follow them.
// =============================================================

import { cityAreas, areasOfPlace, pointOfPlace } from "../../lib/areas";
import { findPlace, isListed, PLACES, type AreaPro } from "../../lib/areaPages";
import { areasIn, REGIONS } from "../../lib/regions";
import { cleanSlate, dbAs, expect, makeBooking, must, pro, root, test, visitor, type Person } from "./lib";

const ALL = REGIONS.flatMap(areasIn);
/** Saved on profiles before the sides existed: these ids must work for ever */
const FIRST_IDS = "kentro ano-poli charilaou toumpa depo kalamaria pylaia chortiatis panorama thermi kato-scholari trilofo mikra vasilika neapoli sykies pefka stavroupoli polixni efkarpia ampelokipoi menemeni evosmos kordelio sindos kalochori peraia nei-epivates agia-triada athens-kentro kolonaki exarchia pagkrati koukaki glyfada marousi kifisia piraeus peristeri patra-kentro irakleio-kentro larisa-kentro volos-kentro kavala-kentro kalamitsa nea-karvali krinides eleftheroupoli chrysoupoli".split(" ");

const choose = async (person: Person, areas: string[]) => {
  const { id } = await pro(person);
  await must(root.from("professional_areas").delete().eq("professional_id", id).select("area_id"));
  if (areas.length > 0) await must(root.from("professional_areas").insert(areas.map((area_id) => ({ professional_id: id, area_id }))).select("area_id"));
};
const move = async (person: Person, city: string, lat: number | null, lng: number | null) =>
  must(root.from("professionals").update({ city, lat, lng }).eq("id", (await pro(person)).id).select("id"));

test.afterEach(async () => {
  for (const person of ["pro", "pro2"] as const) { await choose(person, []); await move(person, "Αθήνα", 37.98, 23.72); }
});

test("Τ1 η λίστα: καμία παλιά περιοχή δεν χάθηκε, και η βάση έχει την ίδια", async () => {
  const ids = ALL.map((a) => a.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(FIRST_IDS.filter((id) => !ids.includes(id))).toEqual([]);
  const pages = PLACES.map((p) => p.id);
  expect(pages.filter((id, i) => pages.indexOf(id) !== i), "two pages with one address").toEqual([]);

  const mine = REGIONS.flatMap((r) => (r.sides.length > 0 ? r.sides : [null]).flatMap((s) =>
    areasIn(s ?? r).map((a) => ({ id: a.id, region: r.id, side: s?.id ?? null, lat: a.lat, lng: a.lng }))));
  const rows = await must(visitor().from("service_areas").select("id, region, side, lat, lng"));
  const sorted = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  expect(sorted(rows)).toEqual(sorted(mine));
});

test("Τ2 κάθε μέρος βρίσκεται με το όνομά του και με το σημείο του", () => {
  const lost = ALL.filter((a) => a.name !== "Κέντρο" && [a.name, ...a.also].some((name) => !areasOfPlace({ name, lat: null, lng: null }).includes(a.id)));
  expect(lost.map((a) => a.id)).toEqual([]);
  expect(ALL.filter((a) => areasOfPlace({ name: "Οδός 5", lat: a.lat, lng: a.lng })[0] === undefined)).toEqual([]);
  // The city is not its villages, "Αττική" is everything
  const thessaloniki = areasOfPlace({ name: "Θεσσαλονίκη", lat: null, lng: null });
  expect(thessaloniki).toContain("pefka");
  expect(thessaloniki).not.toContain("tagarades");
  expect(areasOfPlace({ name: "Αθήνα", lat: 37.98, lng: 23.73 })).toHaveLength(cityAreas(REGIONS[1]).length);
  expect(areasOfPlace({ name: "Αττική", lat: null, lng: null })).toContain("megara");
  expect(pointOfPlace("Αμπελόκηποι"), "two cities have one").toBeNull();
  expect(pointOfPlace("Κατερίνη")).toBeNull();
});

test("Τ3 στο κινητό: μια ολόκληρη πλευρά με ένα πάτημα, βγάζω ένα χωριό, και η αναζήτηση ακολουθεί", async ({ as, page }) => {
  await move("pro2", "Κάτω Σχολάρι", 40.429, 23.03);
  const { id, slug } = await pro("pro2");
  const eleni = await as("pro2");
  await eleni.setViewportSize({ width: 375, height: 740 });
  await eleni.goto("/dashboard?tab=areas");
  await eleni.getByRole("button", { name: /Διάλεξε όλη την περιοχή σου/ }).click();
  const side = eleni.getByRole("checkbox", { name: /Θέρμη και χωριά/ });
  await expect(side).toBeChecked();
  await eleni.getByRole("button", { name: "Περιοχές: Θέρμη και χωριά" }).click();
  await eleni.getByRole("button", { name: "Λιβάδι", exact: true }).click();
  await expect(side).toHaveAttribute("aria-checked", "mixed");
  await eleni.getByLabel("Βρες μια περιοχή").fill("retziki");
  await eleni.getByRole("button", { name: /Πεύκα \(Ρετζίκι\)/ }).first().click();
  await eleni.getByRole("button", { name: "Αποθήκευση Περιοχών" }).click();
  await expect(eleni.getByText("Αποθηκεύτηκε")).toBeVisible();
  expect(await eleni.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  const saved = (await must(root.from("professional_areas").select("area_id").eq("professional_id", id))).map((r) => r.area_id);
  expect(saved).toHaveLength(16); // 16 of the side, one out, Ρετζίκι in
  expect(saved).not.toContain("livadi");
  await eleni.reload();
  await expect(side).toHaveAttribute("aria-checked", "mixed");

  // "Nobody" pages offer people from around, so the count in the results is what tells
  const listed = async (address: string) => {
    await page.goto(address);
    const nobody = await page.getByText("Επαγγελματίες σε κοντινές περιοχές:").count();
    return nobody === 0 && (await page.locator(`a[href*="${slug}"]`).count()) > 0;
  };
  const search = (place: string) => listed(`/services?category=electrician&location=${encodeURIComponent(place)}`);
  expect(await search("Ταγαράδες")).toBe(true);
  expect(await search("tagarades")).toBe(true);
  expect(await search("Ρετζίκι")).toBe(true);
  expect(await search("Θεσσαλονίκη"), "Ρετζίκι is in the city").toBe(true);
  // Taken out: only as somebody who goes close, never as one who comes
  expect(await search("Λιβάδι")).toBe(true);
  await expect(page.locator("article", { has: page.locator(`a[href*="${slug}"]`) })).toContainText("Πάει ως");
  await expect(page.getByRole("heading", { name: "Πηγαίνουν εδώ κοντά" })).toBeVisible();
  expect(await search("Εύοσμος"), "6 km from Ρετζίκι").toBe(true);
  await expect(page.locator("article", { has: page.locator(`a[href*="${slug}"]`) })).toContainText("Πάει ως: Πεύκα");
  expect(await search("Σίνδος"), "further than the limit").toBe(false);
  expect(await listed("/electrician/tagarades")).toBe(true);
  expect(await listed("/electrician/thermi-choria")).toBe(true);
  expect(await listed("/electrician/livadi")).toBe(false);
  expect(await listed("/electrician/dytiki-thessaloniki")).toBe(false);
});

test("Τ4 χωρίς επιλογές όλα μένουν όπως πριν: έως 60 χλμ. από την έδρα", async ({ page }) => {
  await move("pro2", "Κάτω Σχολάρι", 40.429, 23.03);
  const { slug } = await pro("pro2");
  for (const [place, there] of [["Ταγαράδες", true], ["Θεσσαλονίκη", true], ["Πειραιάς", false]] as const) {
    await page.goto(`/services?category=electrician&location=${encodeURIComponent(place)}`);
    await expect(page.locator(`a[href*="${slug}"]`), place).toHaveCount(there ? 1 : 0);
  }
});

test("Τ5 η αρχική προτείνει δικά μας μέρη όταν η Google δεν απαντά", async ({ page }) => {
  await page.goto("/");
  const field = page.locator("[data-location-autocomplete] input").first();
  await field.fill("ampelok");
  await expect(page.getByRole("option", { name: /^Αμπελόκηποι\s*(Αθήνα|Θεσσαλονίκη)/ })).toHaveCount(2);
  await expect(page.getByRole("option").first()).toContainText("Αμπελόκηποι");
  await expect(page.getByText("Powered by Google")).toHaveCount(0);
  await page.getByRole("option", { name: /Αθήνα/ }).click();
  await expect(field).toHaveValue("Αμπελόκηποι, Αθήνα");
  // Enter without a choice searches for what was typed
  await field.fill("tagarades");
  await expect(page.getByRole("option")).toHaveCount(1);
  await field.press("Enter");
  await expect(page).toHaveURL(/services\?.*tagarades/);
});

test("Τ6 εγγραφή: διαλέγω περιοχές και σώζονται", async ({ page }) => {
  const email = `areas.${Date.now()}@trustia.test`, password = "Copy-only-2026!";
  const made = await root.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Τάσος Περιοχής" } });
  const uid = made.data.user!.id;
  try {
    await page.goto("/login");
    await page.locator("input[type=email]").fill(email);
    await page.locator("input[type=password]").fill(password);
    await page.locator("form button[type=submit]").click();
    await expect(page).not.toHaveURL(/login/);
    await page.goto("/register/professional");
    const next = page.getByRole("button", { name: "Επόμενο" });
    await page.getByRole("button", { name: "Ελαιοχρωματιστής" }).click();
    for (let i = 0; i < 3; i++) await next.click();
    await page.getByLabel("Όνομα *").fill("Τάσος");
    await page.getByLabel("Επώνυμο *").fill("Περιοχής");
    await page.getByLabel("Τηλέφωνο *").fill("2100000008");
    await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Πειραιάς");
    await page.getByRole("option", { name: /Πειραιάς.*Αθήνα/ }).last().click();
    await page.getByRole("button", { name: /Διάλεξε όλη την περιοχή σου/ }).click();
    await expect(page.getByText("Πειραιάς και γύρω (όλες)")).toBeVisible();
    await next.click();
    await expect(page.getByText("Πειραιάς και γύρω (όλες)")).toBeVisible();
    for (const box of await page.getByRole("checkbox").all()) if (await box.isVisible()) await box.check();
    await page.getByRole("button", { name: "Φτιάξε το προφίλ μου" }).click();
    await expect(page).toHaveURL(/dashboard/);
    const row = await must(root.from("professionals").select("city, lat, professional_areas(area_id)").eq("user_id", uid).single());
    expect(row.lat).toBeCloseTo(37.94, 1);
    expect(row.professional_areas.map((a: { area_id: string }) => a.area_id).sort()).toEqual(areasIn(REGIONS[1].sides.find((s) => s.id === "peiraias-gyro")!).map((a) => a.id).sort());
  } finally {
    await root.from("professionals").delete().eq("user_id", uid);
    await root.auth.admin.deleteUser(uid);
  }
});

test("Τ7 «μπορούν να σε βοηθήσουν κοντά σου»: όχι όποιος δεν πηγαίνει εκεί", async () => {
  await cleanSlate();
  // The one who was asked is in Κηφισιά; the other plumber is 14 km away, in Πειραιάς
  await move("pro", "Κηφισιά", 38.074, 23.811);
  const other = await pro("pro2");
  await must(root.from("professionals").update({ category_id: "plumber", city: "Πειραιάς", lat: 37.942, lng: 23.646 }).eq("id", other.id).select("id"));
  try {
    const booking = await makeBooking("customer", "pro", { status: "declined" });
    const maria = await dbAs("customer");
    const offered = async () => (await must(maria.rpc("similar_professionals", { p_booking_id: booking.id }))).map((p: { id: string }) => p.id).includes(other.id);
    expect(await offered(), "chose nothing: the distance decides").toBe(true);
    await choose("pro2", ["piraeus", "nikaia"]);
    expect(await offered(), "does not go to Κηφισιά").toBe(false);
    await choose("pro2", ["piraeus", "kifisia"]);
    expect(await offered()).toBe(true);
    await choose("pro", ["marousi"]);
    expect(await offered(), "the first one works only in Μαρούσι").toBe(false);
  } finally {
    await root.from("professionals").update({ category_id: "electrician" }).eq("id", other.id);
    await cleanSlate();
  }
});

test("Τ8 κανείς δεν αλλάζει τη λίστα των περιοχών, ούτε τις περιοχές άλλου", async () => {
  const nikos = await dbAs("pro"), eleni = await pro("pro2");
  for (const who of [visitor(), nikos]) {
    expect((await who.from("service_areas").insert({ id: "x", region: "x", lat: 1, lng: 1 })).error).not.toBeNull();
    expect((await who.from("service_areas").delete().eq("id", "thermi")).error).not.toBeNull();
    expect((await who.from("professional_areas").insert({ professional_id: eleni.id, area_id: "thermi" })).error).not.toBeNull();
    expect((await who.rpc("areas_near", { p_lat: 40, p_lng: 23 })).error).not.toBeNull();
  }
});

test("Τ9 ποιες σελίδες δίνουμε στην Google", () => {
  const person = (id: string, ...areas: string[]): AreaPro => ({ id, city: null, lat: 40.55, lng: 23.02, areas });
  const listed = (pros: AreaPro[]) => PLACES.filter((p) => isListed(p, pros)).map((p) => p.id);
  // Chose nothing: only the pages of the cities within 60 km
  expect(listed([person("1"), person("2"), person("3")])).toEqual(["thessaloniki"]);
  // Two are too few
  expect(listed([person("1", "tagarades"), person("2", "tagarades")])).toEqual([]);
  // The same three everywhere: one page is enough, not sixteen
  const village = ["thermi", "tagarades", "kato-scholari"];
  expect(listed([person("1", ...village), person("2", ...village), person("3", ...village)])).toEqual(["thermi-choria"]);
  // Others in the city: the side of the villages says something new, the one of the centre repeats the city
  const others = [person("4", "kentro"), person("5", "kentro"), person("6", "kentro")];
  expect(listed([person("1", ...village), person("2", ...village), person("3", ...village), ...others])).toEqual(["thessaloniki", "thermi-choria"]);
  // Four on the side, three of them in Ταγαράδες: a page of its own
  expect(listed([person("1", "tagarades"), person("2", "tagarades"), person("3", "tagarades"), person("4", "thermi"), ...others])).toEqual(["thessaloniki", "thermi-choria", "tagarades"]);
  expect(findPlace("tagarades")?.side?.id).toBe("thermi-choria");
});
