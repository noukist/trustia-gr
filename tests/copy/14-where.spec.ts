// Which place: nobody with a flooded kitchen wants a list of all Greece
import { test, expect } from "./lib";

test("Ε30 a place is known in Greek and English, without accents", async ({ request }) => {
  const first = async (q: string) => (await (await request.get(`/api/villages?q=${encodeURIComponent(q)}`)).json()).places[0]?.name;
  for (const [typed, name] of [["θεσσαλονικη", "Θεσσαλονίκη"], ["Chania", "Χανιά"], ["ano poli", "Άνω Πόλη"], ["Athens", "Αθήνα"],
    ["piraeus", "Πειραιάς"], ["Heraklion", "Ηράκλειο"], ["rhodes", "Ρόδος"], ["corfu", "Κέρκυρα"]]) expect(await first(typed), typed).toBe(name);
  expect(await first("δεν υπάρχει")).toBeUndefined();
  const near = async (lat: number, lng: number) => (await (await request.get(`/api/villages?lat=${lat}&lng=${lng}`)).json()).places[0]?.name;
  expect(await near(40.61, 22.98)).toBe("Νέα Ελβετία"); // a neighbourhood of Θεσσαλονίκη, next to Τούμπα
  expect(await near(36, 20)).toBeUndefined(); // open sea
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
  const asked: string[] = [];
  const open = async (options: object) => {
    const context = await browser.newContext({ locale: "el-GR", ...options });
    const page = await context.newPage();
    page.on("request", (r) => { const u = new URL(r.url()); if (u.searchParams.has("lat") && u.pathname === "/api/villages") asked.push(u.search); });
    await page.goto("/services?category=plumber");
    await page.getByRole("region", { name: "Πού;" }).getByRole("button", { name: "Κοντά μου" }).click();
    return page;
  };
  const yes = await open({ permissions: ["geolocation"], geolocation: { latitude: 40.61327, longitude: 22.97612 } });
  // The page goes on with the name of the place, not with where the person stands
  await expect(yes.getByRole("heading", { level: 1 })).toContainText("Νέα Ελβετία");
  expect(yes.url()).not.toMatch(/40\.61327|22\.97612/);
  expect(asked).toEqual(["?lat=40.61&lng=22.98"]);
  const no = await open({});
  await expect(no.getByRole("alert").filter({ hasText: "Γράψε το χωριό ή την περιοχή σου" })).toBeVisible();
  await yes.context().close(); await no.context().close();
});
