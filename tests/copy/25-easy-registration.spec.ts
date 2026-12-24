// A professional registers on a phone, between two jobs: the question is
// in sight, the trade is found by typing, "Next" says what is missing,
// nothing is asked twice. And "Who told you about us?" (migration 135)
import { devices, type Page } from "@playwright/test";
import { PRO_TERMS_TEXT } from "../../lib/consent";
import { test, expect, SEND_HOUR, day, root, must, cleanSlate, signIn, visitor, dbAs, pro, API, KEY, PASSWORD } from "./lib";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
test.use(iphone);
test.beforeEach(cleanSlate);

const RESPONSIBLE = "Εμείς δίνουμε την τεχνολογία. Για τη δουλειά και για όσα γράφετε, υπεύθυνοι είστε εσείς.";
const next = (page: Page) => page.getByRole("button", { name: "Επόμενο" });
const source = async (id: string) => (await must(root.from("professional_sources").select("heard_from").eq("professional_id", id)))[0]?.heard_from;

/** A new account without a profile, signed in on this phone */
async function newcomer(page: Page) {
  const email = `kinito.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(made.error).toBeNull();
  await signIn(page, email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  return { email, id: made.data.user!.id };
}

test("Ζ30 on a phone each question stands in the upper half and Next is always in sight", async ({ page }) => {
  await page.goto("/register/professional?category=plumber");
  await expect(page.getByText(/Στο τέλος θα χρειαστείς/)).toBeVisible();
  for (const question of ["Τι δουλειά κάνεις;", "Πώς θέλεις να δέχεσαι κρατήσεις;", "Στοιχεία προφίλ"]) {
    const title = page.getByRole("heading", { name: question });
    await expect(title).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    expect((await title.boundingBox())!.y, question).toBeLessThan(page.viewportSize()!.height / 2);
    await expect(next(page)).toBeInViewport({ ratio: 1 });
    if (question !== "Στοιχεία προφίλ") await next(page).click();
  }
});

test("Ζ31 the trade is found by typing, also in greeklish, and an unknown one becomes a request", async ({ page }) => {
  await page.goto("/register/professional");
  await next(page).click();
  await expect(page.getByText("Διάλεξε πρώτα τι δουλειά κάνεις.").first(), "Next says what is missing").toBeVisible();
  const search = page.getByLabel("Γράψε τη δουλειά σου");
  await search.fill("ydravlikos");
  await expect(page.locator(".trade-grid .trade-card")).toHaveCount(1);
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "Υδραυλικός" })).toHaveAttribute("aria-pressed", "true");

  await search.fill("ξεματιάστρα");
  await expect(page.getByText(/Δεν το βρήκαμε/)).toBeVisible();
  await page.getByRole("button", { name: "Δεν βρίσκω την κατηγορία μου" }).click();
  await expect(page.getByLabel("Πες μας τι δουλειά κάνεις"), "not typed again").toHaveValue("ξεματιάστρα");
  await next(page).click();
  await expect(page.getByText(/Βήμα 2 από 4/)).toBeVisible();
});

test("Ζ32 missing answers are named beside their field, and the email is not asked without an account", async ({ page }) => {
  await page.goto("/register/professional?category=plumber");
  await next(page).click();
  await next(page).click();
  await expect(page.getByLabel("Τηλέφωνο *")).toBeVisible();
  await expect(page.locator(".pro-card input[type=email]")).toHaveCount(0);
  await page.getByLabel("Όνομα *").fill("Νίκος");
  await page.getByLabel("Τηλέφωνο *").fill("69");
  await next(page).click();
  await expect(page.getByLabel("Επώνυμο *")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Όνομα *")).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Κάτι λείπει από το τηλέφωνο. Θέλει 10 ψηφία.")).toBeVisible();
  await expect(page.getByText("Γράψε την πόλη ή την περιοχή σου.")).toBeVisible();

  // Half a licence: the folded part opens by itself and stays open while it is corrected
  await page.getByLabel("Επώνυμο *").fill("Δοκιμής");
  await page.getByLabel("Τηλέφωνο *").fill("2100000032");
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  const licence = page.locator("summary", { hasText: "Άδεια" });
  await licence.click();
  await page.locator("#licence-number").fill("Υ-1");
  await licence.click();
  await next(page).click();
  await expect(page.locator("#licence-issuer")).toBeVisible();
  await page.locator("#licence-issuer").pressSequentially("Περιφέρεια");
  await expect(page.locator("#licence-issuer")).toHaveValue("Περιφέρεια");
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Όλα σωστά;" })).toBeVisible();
});

test("Ζ33 who told them about us is saved, the plan can be changed, and the admin reads both", async ({ page, as }) => {
  const me = await newcomer(page);
  await page.goto("/register/professional?category=plumber");
  await next(page).click();
  await next(page).click();
  await expect(page.locator(".pro-card input[type=email]"), "filled in from the account").toHaveValue(me.email);
  await page.getByLabel("Όνομα *").fill("Μήτσος");
  await page.getByLabel("Επώνυμο *").fill("Συστημένος");
  await page.getByLabel("Τηλέφωνο *").fill("2100000033");
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  await next(page).click();
  await page.getByRole("button", { name: /^Αλλαγή: Μετά τη δωρεάν/ }).click();
  await page.getByRole("button", { name: /6 Μήνες/ }).click();
  await page.getByLabel("Ποιος σου μίλησε για εμάς; (προαιρετικό)").fill("Ο ξάδερφος   ο Τάκης");
  await expect(page.getByRole("checkbox"), "offers: asked, because this account never answered").toHaveCount(2);
  // Without the tick nothing is saved, and the page says where it is missing
  await expect(page.getByText(RESPONSIBLE)).toBeVisible();
  const done = page.getByRole("button", { name: "Ολοκλήρωση Εγγραφής" }), tick = page.getByRole("checkbox", { name: PRO_TERMS_TEXT.el });
  await expect(tick).not.toBeChecked();
  await done.click();
  await expect(page.getByText("Για να ολοκληρώσεις, βάλε τικ εδώ.")).toBeInViewport();
  expect(await must(root.from("professionals").select("id").eq("user_id", me.id))).toEqual([]);
  await tick.check();
  await done.click();
  await expect(page).toHaveURL(/dashboard/);

  const [row] = await must(root.from("professionals").select("id, billing_plan, email").eq("user_id", me.id));
  expect(row).toMatchObject({ billing_plan: "semi", email: me.email });
  const signed = await must(root.from("consents").select("granted, source, locale, created_at").eq("user_id", me.id).eq("text_id", PRO_TERMS_TEXT.id));
  expect(signed).toHaveLength(1);
  expect(signed[0]).toMatchObject({ granted: true, source: "register_professional", locale: "el" });
  expect(Date.now() - Date.parse(signed[0].created_at), "with the date").toBeLessThan(60_000);
  await expect.poll(() => source(row.id)).toBe("Ο ξάδερφος ο Τάκης");
  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  await expect(admin.getByText("Ποιος μίλησε για εμάς: Ο ξάδερφος ο Τάκης")).toBeVisible();

  // The account goes, and the name of the other person with it
  await must(root.from("professionals").update({ deleted_at: new Date().toISOString() }).eq("id", row.id).select("id"));
  expect(await source(row.id)).toBeUndefined();
});

test("Ζ34 nobody else reads or writes who told them, and the first answer stays", async () => {
  const mine = await pro("pro"), db = await dbAs("pro");
  await must(root.from("professional_sources").delete().eq("professional_id", mine.id).select());
  expect((await visitor().rpc("say_who_told_you", { p_text: "x" })).error, "a visitor").not.toBeNull();
  expect((await (await dbAs("customer")).rpc("say_who_told_you", { p_text: "x" })).error?.message).toBe("not_a_professional");

  expect((await db.rpc("say_who_told_you", { p_text: "   " })).error, "empty is no answer").toBeNull();
  expect(await source(mine.id)).toBeUndefined();
  expect((await db.rpc("say_who_told_you", { p_text: "Μ".repeat(500) })).error).toBeNull();
  expect((await source(mine.id)).length).toBe(120);
  expect((await db.rpc("say_who_told_you", { p_text: "άλλος" })).error).toBeNull();
  expect((await source(mine.id)).length, "the first answer stays").toBe(120);

  for (const who of ["customer", "pro2"] as const) {
    const other = await dbAs(who);
    expect((await other.from("professional_sources").select("*").eq("professional_id", mine.id)).data, who).toEqual([]);
    expect((await other.from("professional_sources").insert({ professional_id: (await pro("pro2")).id, heard_from: "x" })).error, who).not.toBeNull();
    await other.from("professional_sources").update({ heard_from: "x" }).eq("professional_id", mine.id);
    await other.from("professional_sources").delete().eq("professional_id", mine.id);
  }
  expect((await source(mine.id)).length, "unchanged after the attacks").toBe(120);
  const asVisitor = await fetch(`${API}/rest/v1/professional_sources?select=*`, { headers: { apikey: KEY } });
  expect(asVisitor.status, "a visitor has no right to the table").toBe(401);
  expect((await db.from("professional_sources").select("heard_from")).data, "the owner reads only their own").toHaveLength(1);
  await must(root.from("professional_sources").delete().eq("professional_id", mine.id).select());
});

test("Ζ35 no profile when the signature could not be saved", async ({ page, problems }) => {
  const me = await newcomer(page);
  await page.route(/rpc\/set_consent/, (route) => route.fulfill({ status: 400, json: { message: "unknown_consent" } }));
  await page.goto("/register/professional?category=plumber");
  await next(page).click();
  await next(page).click();
  await page.getByLabel("Όνομα *").fill("Χωρίς");
  await page.getByLabel("Επώνυμο *").fill("Υπογραφή");
  await page.getByLabel("Τηλέφωνο *").fill("2100000035");
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  await next(page).click();
  await page.getByRole("checkbox", { name: PRO_TERMS_TEXT.el }).check();
  await page.getByRole("button", { name: "Ολοκλήρωση Εγγραφής" }).click();
  await expect(page.getByText("Σφάλμα εγγραφής. Δοκίμασε ξανά.")).toBeVisible();
  expect(await must(root.from("professionals").select("id").eq("user_id", me.id))).toEqual([]);
  expect(problems).toEqual([]);
});

test("Ζ36 who answers for the job: one line at the booking button, no tick, and the terms say it", async ({ as }) => {
  const page = await as("customer");
  const line = page.getByText("Η συμφωνία για τη δουλειά είναι με τον επαγγελματία, όχι με το Trustia.");
  const link = line.getByRole("link", { name: "Όροι Χρήσης" });

  // Pick a date
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Ραντεβού" }).first().click();
  await expect(line).toBeVisible();
  await expect(page.locator("form").filter({ has: line }).getByRole("checkbox")).toHaveCount(0);

  // Service, day and hour: the line is on the last step
  await page.goto(`/professional/${(await pro("pro")).slug}`);
  await page.getByRole("button", { name: /ραντεβού|κράτηση/i }).first().click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await page.locator("input[type=date]").fill(day(4));
  await page.getByRole("button", { name: "11:00", exact: true }).click();
  await page.getByRole("button", { name: /Επόμενο/ }).click();
  await expect(page.getByRole("button", { name: SEND_HOUR })).toBeVisible();
  await expect(line).toBeVisible();

  // The terms open beside the form, which stays as it was
  const [terms] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await expect(terms.getByRole("heading", { name: "3. Ποιος ευθύνεται για τι" })).toBeVisible();
  await expect(terms.getByText("Δεν τα ελέγχουμε πριν δημοσιευτούν")).toBeVisible();
  await expect(terms.getByText("Εμείς ευθυνόμαστε για όσα λέμε οι ίδιοι.")).toBeVisible();
  await expect(terms.getByText("Δεν ελέγχουμε ποιος είναι ούτε τι ξέρει να κάνει")).toBeVisible();
  await expect(terms.getByText("Καμία θέση δεν πωλείται.")).toBeVisible();
  await expect(page.getByRole("button", { name: SEND_HOUR })).toBeVisible();

  await terms.goto("/en/terms");
  await expect(terms.getByText("We are responsible for what we say ourselves.")).toBeVisible();
});

test("Ζ37 who is responsible: read once in each registration, without another tick", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByText(RESPONSIBLE)).toBeVisible();
  await expect(page.getByRole("checkbox"), "the terms and the offers, as before").toHaveCount(2);

  // A professional reads it at the end of their own registration (Ζ33), so not here too
  await page.goto("/register?next=/register/professional");
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(page.getByText(RESPONSIBLE)).toHaveCount(0);

  await page.goto("/en/register");
  await expect(page.getByText("We provide the technology.")).toBeVisible();
});
