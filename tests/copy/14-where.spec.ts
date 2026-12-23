// Which place: nobody with a flooded kitchen wants a list of all Greece
import { test, expect } from "./lib";
import { findPlace, nearestName } from "../../lib/places";
import { UNTIL_HELP } from "../../lib/until-help";
import { CATEGORIES } from "../../lib/constants";

test("Ε30 a place is known in Greek and English, without accents", () => {
  expect(findPlace("θεσσαλονικη")?.el).toBe("Θεσσαλονίκη");
  expect(findPlace("Chania")?.el).toBe("Χανιά");
  expect(findPlace("ano poli")?.el).toBe("Άνω Πόλη");
  expect(findPlace("Κέντρο")).toBeNull();
  expect(findPlace("δεν υπάρχει")).toBeNull();
  expect(nearestName(40.61, 22.98)?.el).toBe("Τούμπα");
  expect(nearestName(36, 20)).toBeNull(); // open sea
});

test("Ε31 without a place the results ask for it first, and the list stays", async ({ page }) => {
  await page.goto("/services?category=plumber&sort=rating");
  const ask = page.getByRole("region", { name: "Πού;" });
  await expect(ask).toBeVisible();
  await expect(page.locator('a[href*="/professional/"]').first()).toBeVisible();
  // An empty answer says what is missing
  await ask.getByRole("button", { name: "Βρες κοντά" }).click();
  await expect(ask.getByRole("alert")).toBeVisible();
  await ask.getByRole("combobox").fill("thessaloniki");
  await ask.getByRole("button", { name: "Βρες κοντά" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Θεσσαλονίκη");
  await expect(page).toHaveURL(/category=plumber.*sort=rating.*lat=40\.6/);
  await expect(ask).toHaveCount(0);
});

test("Ε32 near me sends only a rounded point, and a refusal is explained", async ({ browser }) => {
  const open = async (options: object) => {
    const context = await browser.newContext({ locale: "el-GR", ...options });
    const page = await context.newPage();
    await page.goto("/services?category=plumber");
    await page.getByRole("button", { name: "Κοντά μου" }).click();
    return page;
  };
  const yes = await open({ permissions: ["geolocation"], geolocation: { latitude: 40.61327, longitude: 22.97612 } });
  await expect(yes).toHaveURL(/lat=40\.61&lng=22\.98$/);
  await expect(yes.getByRole("heading", { level: 1 })).toContainText("κοντά σε");
  const no = await open({});
  await expect(no.getByRole("alert").filter({ hasText: "Δεν βρήκαμε πού είσαι" })).toBeVisible();
  await yes.context().close(); await no.context().close();
});

test("Ε33 until help comes: three steps with a source, for the five urgent trades only", async ({ page }) => {
  expect(Object.keys(UNTIL_HELP).sort()).toEqual(["drainage", "electrician", "heating", "locksmith", "plumber"]);
  for (const [id, steps] of Object.entries(UNTIL_HELP)) {
    expect(CATEGORIES.some((c) => c.id === id), id).toBe(true);
    for (const s of steps) expect(s.sources.length, s.title[0]).toBeGreaterThan(0);
  }
  for (const [path, title, first] of [["/services?category=plumber", "Επείγον;", "Κλείσε το νερό"],
    ["/electrician/kentro", "Επείγον;", "Έπεσε το ρελέ;"], ["/en/services?category=heating", "Urgent?", "Smell of gas? Get out"]]) { // English last: the site remembers it
    await page.goto(path);
    await expect(page.getByText(first)).toBeHidden();
    await page.getByText(title).click();
    await expect(page.getByText(first)).toBeVisible();
    await expect(page.locator('a[href="tel:112"]')).toBeVisible();
  }
  for (const path of ["/services?category=hairdresser", "/services?category=constructor", "/services"]) {
    await page.goto(path);
    await expect(page.locator("details.until-help")).toHaveCount(0);
  }
});
