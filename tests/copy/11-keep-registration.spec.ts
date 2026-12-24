// A professional who fills in the registration before having an account
// must find every answer again: after signing in, after a new account
// whose email opens in another tab, and after a refresh
import type { Page } from "@playwright/test";
import { test, expect, root, must, cleanSlate, newestEmail, PASSWORD } from "./lib";

test.beforeEach(cleanSlate);

const NOTICE = /Στο τέλος θα χρειαστείς έναν δωρεάν λογαριασμό/;
const ASK    = /υπάρχει μια εγγραφή που δεν τελείωσε/;
const KEPT   = "Κρατήσαμε τις απαντήσεις σου.";

/** Signed out: all five steps, up to the page that asks who you are */
async function fillEverything(page: Page, phone: string) {
  await page.goto("/register/professional");
  await expect(page.getByText(NOTICE), "said at the first step").toBeVisible();
  const next = page.getByRole("button", { name: "Επόμενο" });
  await page.getByRole("button", { name: "Ελαιοχρωματιστής" }).click();
  await next.click();
  await next.click();
  await next.click();
  await page.getByLabel("Όνομα *").fill("Σάκης");
  await page.getByLabel("Επώνυμο *").fill("Μπογιατζής");
  await page.getByLabel("Τηλέφωνο *").fill(phone);
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  await next.click();
  for (const box of await page.getByRole("checkbox").all()) if (await box.isVisible()) await box.check();
  await page.getByRole("button", { name: "Συνέχεια με λογαριασμό" }).click();
  await page.waitForURL(/\/login\?next=/);
}

/** The last button is ready at once, and what it saves is what was written before */
async function finish(page: Page, email: string, phone: string) {
  await expect(page.getByText(KEPT)).toBeVisible();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await page.getByRole("button", { name: "Ολοκλήρωση Εγγραφής" }).click();
  await expect(page).toHaveURL(/dashboard/);
  const [row] = await must(root.from("professionals").select("first_name, last_name, city, category_id").eq("phone", phone));
  expect(row, email).toEqual({ first_name: "Σάκης", last_name: "Μπογιατζής", city: "Λάρισα", category_id: "painter" });
  expect(await page.evaluate(() => localStorage.getItem("trustia_registration")), "nothing stays behind").toBeNull();
}

test("Ζ20 the answers survive signing in", async ({ page }) => {
  const email = `palios.${Date.now()}@trustia.test`;
  expect((await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).error).toBeNull();
  await fillEverything(page, "2100000020");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/register\/professional/);
  await finish(page, email, "2100000020");
});

test("Ζ21 the answers survive a new account, with the email opened in another tab", async ({ page, context }) => {
  const email = `kainourgios.${Date.now()}@trustia.test`, start = Date.now() - 1000;
  await fillEverything(page, "2100000021");
  await page.getByRole("link", { name: "Πρώτη φορά εδώ; Φτιάξε λογαριασμό" }).click();
  await page.waitForURL(/\/register\?next=/);
  await page.locator("input[type=email]").fill(email);
  for (const field of await page.locator("input[type=password]").all()) await field.fill(PASSWORD);
  for (const box of await page.locator("form input[type=checkbox]").all()) await box.check();
  await page.locator("form button[type=submit]").click();
  const tab = await context.newPage();
  await tab.goto((await newestEmail(email, start)).link);
  await tab.getByRole("link", { name: "Είμαι επαγγελματίας" }).click();
  await tab.waitForURL(/register\/professional/);
  // Another tab: it could be another person, so it asks and shows nothing yet
  await expect(tab.getByText(ASK)).toBeVisible();
  await expect(tab.getByText(KEPT)).toHaveCount(0);
  await tab.getByRole("button", { name: "Ναι, συνέχισέ την" }).click();
  await finish(tab, email, "2100000021");
});

test("Ζ22 a refresh keeps the step, a newly chosen category wins, and Start over empties the form", async ({ page }) => {
  await page.goto("/register/professional");
  await expect(page.getByText(NOTICE)).toBeVisible();
  await page.getByRole("button", { name: "Ελαιοχρωματιστής" }).click();
  await page.getByRole("button", { name: "Επόμενο" }).click();
  await page.getByRole("button", { name: "Επόμενο" }).click();
  await page.reload();
  await expect(page.getByText(/Βήμα 3 από 5/)).toBeVisible();

  await page.goto("/register/professional?category=plumber");
  await expect(page.getByText(KEPT)).toBeVisible();
  await expect(page.getByText(/Βήμα 1 από 5/)).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("trustia_registration")!).data.categoryId)).toBe("plumber");

  await page.getByRole("button", { name: "Ξεκίνα από την αρχή" }).click();
  await expect(page.getByText(KEPT)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Επόμενο" })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("trustia_registration"))).toBeNull();
});

test("Ζ23 answers older than a day are forgotten", async ({ page }) => {
  await page.goto("/register/professional");
  await page.evaluate(() => localStorage.setItem("trustia_registration",
    JSON.stringify({ data: { firstName: "Παλιός", categoryId: "painter" }, step: 4, ref: null, savedAt: Date.now() - 25 * 3_600_000 })));
  await page.reload();
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect(page.getByText(KEPT)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("trustia_registration"))).toBeNull();
});

const HOUR = 3_600_000;
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("trustia_registration") ?? "null"));
const put  = (page: Page, hours: number, owner: string | null = null) => page.evaluate(([savedAt, owner]) => localStorage.setItem("trustia_registration",
  JSON.stringify({ data: { firstName: "Σάκης", lastName: "Μπογιατζής", phone: "2100000024", categoryId: "painter", billingPlan: "annual" }, step: 4, ref: null, owner, savedAt })), [Date.now() - hours * 3_600_000, owner] as const);

test("Ζ24 the day starts at the last answer, and any page deletes older ones", async ({ page }) => {
  await page.goto("/contact");
  await put(page, 23);
  const before = (await kept(page)).savedAt;
  await page.goto("/register/professional");
  await page.getByRole("button", { name: "Ναι, συνέχισέ την" }).click();
  await expect(page.getByLabel("Όνομα *")).toHaveValue("Σάκης");
  await page.reload();
  await expect(page.getByLabel("Όνομα *"), "the same tab is not asked again").toHaveValue("Σάκης");
  expect((await kept(page)).savedAt, "looking is not answering").toBe(before);
  await page.getByLabel("Όνομα *").fill("Σάκης Β.");
  await expect.poll(async () => (await kept(page)).savedAt).toBeGreaterThan(before + 22 * HOUR);

  await put(page, 30);
  await page.goto("/contact");
  await expect.poll(() => kept(page)).toBeNull();
});

test("Ζ25 on a shared computer nobody sees the answers of somebody else", async ({ as }) => {
  // Signed in as another person: asked first, without a name, and "no" deletes them
  const page = await as("newcomer");
  await page.goto("/contact");
  await put(page, 1);
  await page.goto("/register/professional");
  await expect(page.getByText(ASK)).toBeVisible();
  await expect(page.locator("main, body").first()).not.toContainText("Σάκης");
  await page.getByRole("button", { name: "Όχι, σβήσ’ την" }).click();
  await expect(page.getByText(ASK)).toHaveCount(0);
  expect(await kept(page)).toBeNull();

  // The answers of another account are not even offered
  await put(page, 1, "00000000-0000-4000-8000-000000000000");
  await page.reload();
  await expect.poll(() => kept(page)).toBeNull();
  await expect(page.getByText(ASK)).toHaveCount(0);
});
