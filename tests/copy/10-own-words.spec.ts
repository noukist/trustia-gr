// Search in one's own words (lib/ai/triage): the switch, the answers and the limit of paid calls.
// No model is connected, so the answers here come from the free word rules.
import { test, expect, root, must, visitor, dbAs } from "./lib";
import type { Page } from "@playwright/test";

const KEY = "ai_triage";
const turn = async (enabled: boolean) =>
  must(root.from("platform_settings").upsert({ key: KEY, value: { enabled } }).select("key"));
const clear = async () => {
  await must(root.from("platform_settings").delete().eq("key", KEY).select("key"));
  await must(root.from("ai_calls").delete().gt("id", 0).select("id"));
};
test.beforeEach(clear);
test.afterAll(clear);

const field = (page: Page) => page.getByRole("combobox", { name: "Τι χρειάζεσαι;" });
const offer = (page: Page) => page.getByRole("option", { name: "Βρες ποια υπηρεσία ταιριάζει" });

test("Τ1 closed from the start; the admin tries it, opens it, and a visitor finds a plumber", async ({ as, page }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=settings");
  await expect(admin.getByText("Κλειστό για τους επισκέπτες")).toBeVisible(); // no row in the database means closed
  // The home page remembers the switch until the panel changes it, also from an earlier run
  await admin.getByRole("button", { name: "Άνοιξέ το" }).click();
  await admin.getByRole("button", { name: "Κλείσε το" }).click();
  await expect(admin.getByText("Κλειστό για τους επισκέπτες")).toBeVisible();

  await page.goto("/");
  await field(page).fill("τρέχει νερό κάτω από τον νεροχύτη");
  await expect(page.getByRole("option", { name: "Υδραυλικός" })).toBeVisible(); // the search knows the word by itself
  await field(page).fill("δεν έχουμε ζεστό νερό από χθες");
  await expect(page.getByText("Δεν έχουμε αυτή την υπηρεσία")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);

  await admin.getByLabel("Δοκίμασε ένα αίτημα").fill("Μυρίζει αέριο στην κουζίνα");
  await admin.getByRole("button", { name: "Δοκιμή" }).click();
  await expect(admin.getByText(/κάλεσε το 199/)).toBeVisible();
  await admin.getByRole("button", { name: "Άνοιξέ το" }).click();
  await expect(admin.getByText("Ανοιχτό για όλους")).toBeVisible();

  await page.reload();
  await field(page).fill("δεν έχουμε ζεστό νερό από χθες");
  await offer(page).click();
  await page.getByRole("option", { name: "Υδραυλικός" }).click();
  await expect(field(page)).toHaveValue("Υδραυλικός");
  await page.getByRole("button", { name: /Αναζήτηση/ }).first().click();
  await expect(page).toHaveURL(/\/services\?category=plumber/);
});

test("Τ2 with the keyboard; danger gets advice, nonsense gets a way out, and closing counts at once", async ({ as, page }) => {
  // Opened from the panel, so that the page does not show an older answer
  const admin = await as("admin");
  await admin.goto("/admin?tab=settings");
  await admin.getByRole("button", { name: "Άνοιξέ το" }).click();
  await expect(admin.getByText("Ανοιχτό για όλους")).toBeVisible();

  await page.goto("/");
  await field(page).fill("mirizei aerio stin kouzina"); // the word also fits kitchens: the danger goes first
  await field(page).press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Πρώτα η ασφάλεια" })).toContainText("199");
  await field(page).fill("ποιος κέρδισε τον αγώνα");
  await field(page).press("Enter");
  await expect(page.getByText("Δεν έχουμε αυτή την υπηρεσία")).toBeVisible();

  await admin.getByRole("button", { name: "Κλείσε το" }).click();
  await expect(admin.getByText("Κλειστό για τους επισκέπτες")).toBeVisible();
  await field(page).fill("δεν έχουμε ζεστό νερό από χθες"); // this page was opened while it was on
  await field(page).press("Enter");
  await expect(page.getByText("Κάτι δεν πήγε καλά")).toBeVisible();
});

test("Τ3 paid calls: closed means none, and thirty at the same moment give twenty", async () => {
  const customer = await dbAs("customer"), other = await dbAs("customer2");
  const take = async (db: typeof customer) => (await must(db.rpc("take_ai_call", { p_feature: "triage" }))) as { ok: boolean; reason?: string };

  expect((await visitor().rpc("take_ai_call", { p_feature: "triage" })).error).toBeTruthy();
  expect(await take(customer)).toEqual({ ok: false, reason: "off" });

  await turn(true);
  const answers = await Promise.all(Array.from({ length: 30 }, () => take(customer)));
  expect(answers.filter((a) => a.ok)).toHaveLength(20);
  expect(answers.find((a) => !a.ok)?.reason).toBe("person");
  expect(await take(other)).toEqual({ ok: true });

  // Everybody together: 100 in a day, 1,000 in 30 days
  const fill = (count: number, called_at: string) => must(root.from("ai_calls").insert(Array.from({ length: count }, () => ({ feature: "triage", called_at }))).select("id"));
  await fill(79, new Date().toISOString());
  expect(await take(other)).toEqual({ ok: false, reason: "day" });
  await must(root.from("ai_calls").delete().gt("id", 0).select("id"));
  await fill(1000, new Date(Date.now() - 3 * 86_400_000).toISOString());
  expect(await take(other)).toEqual({ ok: false, reason: "month" });
});

test("Τ4 nobody turns it on, reads the counter or adds to it without the right", async () => {
  const customer = await dbAs("customer");
  await customer.from("platform_settings").upsert({ key: KEY, value: { enabled: true } });
  expect(await must(root.from("platform_settings").select("key").eq("key", KEY))).toEqual([]);
  expect((await customer.from("ai_calls").select("id")).error).toBeTruthy();
  expect((await customer.from("ai_calls").insert({ feature: "triage" })).error).toBeTruthy();
  expect((await customer.rpc("ai_usage", { p_feature: "triage" })).error).toBeTruthy();
  expect(await must((await dbAs("admin")).rpc("ai_usage", { p_feature: "triage" }))).toEqual({ day: 0, month: 0 });
});
