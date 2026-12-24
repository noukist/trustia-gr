// Which place: nobody with a flooded kitchen wants a list of all Greece
import { test, expect } from "./lib";
import { findPlace, nearestName } from "../../lib/known-places";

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
