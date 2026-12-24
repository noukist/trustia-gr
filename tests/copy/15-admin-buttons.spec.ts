// tests/copy/15-admin-buttons.spec.ts
// The buttons of the admin, tab by tab: what they change, and what visitors
// then see. Stories Α5 to Α13. Reports, suspending, prices and rights: 04, 05, 09.
import { readFileSync } from "node:fs";
import { cleanSlate, dbAs, expect, must, pro, root, test } from "./lib";

test.beforeEach(cleanSlate);

test("Α5 an announcement: write it, visitors read it in both languages, change it, delete it", async ({ as, page }) => {
  await must(root.from("announcements").delete().neq("id", "00000000-0000-0000-0000-000000000000").select("id"));
  const admin = await as("admin");
  await admin.goto("/admin?tab=announcements");
  await admin.getByRole("button", { name: "Νέα ανακοίνωση" }).click();
  await admin.getByPlaceholder(/Τώρα θα βρεις/).fill("Δοκιμαστική ανακοίνωση");
  await admin.getByPlaceholder(/New category/).fill("Trial announcement");
  await admin.locator("form button[type=submit]").click();
  await expect(admin.locator("form")).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText("Δοκιμαστική ανακοίνωση").first()).toBeVisible();
  await page.goto("/en");
  await expect(page.getByText("Trial announcement").first()).toBeVisible();

  await admin.getByRole("button", { name: "Αλλαγή ανακοίνωσης" }).click();
  await admin.getByPlaceholder(/Τώρα θα βρεις/).fill("Άλλαξε το κείμενο");
  await admin.locator("form button[type=submit]").click();
  await expect(admin.locator("form")).toHaveCount(0);
  await page.context().clearCookies(); // the language of the last visit
  await page.goto("/");
  await expect(page.getByText("Άλλαξε το κείμενο").first()).toBeVisible();

  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Διαγραφή" }).click();
  await expect.poll(async () => (await must(root.from("announcements").select("id"))).length).toBe(0);
  await page.reload();
  await expect(page.getByText("Άλλαξε το κείμενο")).toHaveCount(0);
});

test("Α6 a new trade appears for visitors, changes name, and is hidden again", async ({ as, page }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=categories");
  await admin.getByRole("button", { name: "Νέα κατηγορία" }).click();
  await admin.locator("#cat-el").fill("Δοκιμαστής Κήπων");
  await admin.locator("#cat-en").fill("Garden Tester");
  await admin.locator(".cats-pick input[type=radio]").first().check({ force: true });
  await admin.getByRole("button", { name: "Δημιουργία κατηγορίας" }).click();
  await expect(admin.getByRole("button", { name: /Δοκιμαστής Κήπων/ })).toBeVisible();
  await page.goto("/services");
  await expect(page.getByText("Δοκιμαστής Κήπων").first()).toBeAttached();
  await admin.getByRole("button", { name: /Δοκιμαστής Κήπων/ }).click();
  await admin.locator("#cat-el").fill("Δοκιμαστής Αυλών");
  await admin.getByRole("checkbox", { name: "Φαίνεται στο site" }).uncheck();
  await admin.getByRole("button", { name: "Αποθήκευση", exact: true }).click();
  await expect(admin.getByRole("button", { name: /Δοκιμαστής Αυλών/ })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Δοκιμαστής (Αυλών|Κήπων)/)).toHaveCount(0);
  await must(root.from("categories").delete().eq("name_el", "Δοκιμαστής Αυλών").select("id"));
});

test("Α7 colours: a palette is tried, undone, saved, and visitors get it", async ({ as, page }) => {
  const [old] = await must(root.from("platform_settings").select("key, value").eq("key", "theme"));
  const admin = await as("admin");
  await admin.goto("/admin?tab=appearance");
  const save = admin.getByRole("button", { name: "Αποθήκευση", exact: true });
  await admin.getByRole("button", { name: "Πεύκο και ροδάκινο" }).click();
  await expect(save).toBeEnabled();
  await admin.getByRole("button", { name: "Αναίρεση" }).click();
  await expect(save).toBeDisabled();
  await admin.getByRole("button", { name: "Πεύκο και ροδάκινο" }).click();
  const colour = (await admin.getByLabel("Κύριο: κωδικός χρώματος").inputValue()).toLowerCase();
  await save.click();
  await expect(admin.getByText(/Το site έχει τα νέα χρώματα/)).toBeVisible();
  await page.goto("/");
  expect((await page.content()).toLowerCase()).toContain(colour);
  await admin.getByRole("button", { name: "Τιρκουάζ και χρυσό" }).click();
  await save.click();
  await expect(admin.getByText(/Το site έχει τα νέα χρώματα/)).toBeVisible();
  if (old) await must(root.from("platform_settings").update({ value: old.value }).eq("key", "theme").select("key"));
});

test("Α8 settings: a number is saved, nonsense is refused and changes nothing", async ({ as }) => {
  const value = async () => (await must(root.from("platform_settings").select("value").eq("key", "free_trial_months").single())).value;
  const old = await value();
  const admin = await as("admin");
  await admin.goto("/admin?tab=settings");
  // Its plain name once the settings have one (PR 62)
  const name = admin.locator("p, label").filter({ hasText: /^(free_trial_months|Δωρεάν μήνες.*)$/ }).first();
  const field = name.locator("xpath=following::input[1]");
  const save = name.locator("xpath=following::button[1]");
  await field.fill("7");
  await save.click();
  await expect.poll(value).toBe(7);
  for (const wrong of ["πολλοί", "-3", "", "6 μήνες"]) {
    await field.fill(wrong);
    await save.click();
    await expect(admin.getByText(/Γράψε έναν (ακέραιο )?αριθμό/)).toBeVisible();
    expect(await value(), `after writing "${wrong}"`).toBe(7);
  }
  await must(root.from("platform_settings").update({ value: old }).eq("key", "free_trial_months").select("key"));
});

test("Α9 a group is made, a person added with an email, everything taken back", async ({ as }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=staff");
  await admin.getByRole("button", { name: "Νέα ομάδα" }).click();
  await admin.locator("#group-name").fill("Δοκιμαστική ομάδα");
  await admin.locator("form").filter({ has: admin.locator("#group-name") }).locator("input[type=checkbox]").first().check();
  await admin.getByRole("button", { name: "Δημιουργία ομάδας" }).click();
  await expect(admin.getByRole("button", { name: "Αλλαγή της ομάδας Δοκιμαστική ομάδα" })).toBeVisible();

  await admin.locator("#staff-email").fill("kanenas.akoma@trustia.test");
  await admin.locator("#staff-group").selectOption({ label: "Δοκιμαστική ομάδα" });
  await admin.getByRole("button", { name: "Πρόσθεσε" }).click();
  const cancel = admin.getByRole("button", { name: "Ακύρωσε την πρόσκληση για το kanenas.akoma@trustia.test" });
  await expect(cancel).toBeVisible();
  await cancel.click();
  await expect(cancel).toHaveCount(0);

  await admin.getByRole("button", { name: "Αλλαγή της ομάδας Δοκιμαστική ομάδα" }).click();
  await admin.locator("#group-name").fill("Άλλη ομάδα");
  await admin.getByRole("button", { name: "Αποθήκευση", exact: true }).click();
  await admin.getByRole("button", { name: "Διαγραφή της ομάδας Άλλη ομάδα" }).click();
  await admin.getByRole("button", { name: "Ναι, διάγραψε" }).click();
  await expect(admin.getByRole("button", { name: "Αλλαγή της ομάδας Άλλη ομάδα" })).toHaveCount(0);
  expect(await must(root.from("roles").select("id").eq("name", "Άλλη ομάδα"))).toEqual([]);
});

test("Α10 a message: taken over, a note, closed, opened again, left for another", async ({ as }) => {
  const subject = "Ερώτηση " + Date.now();
  await must(root.from("contact_messages").insert({ name: "Κυρία Βάσω", email: "vaso@example.invalid", subject, message: "Πώς γράφομαι;" }).select("id"));
  const admin = await as("admin");
  await admin.goto("/admin?tab=inbox");
  await admin.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(admin.getByText("Πώς γράφομαι;")).toBeVisible();
  await admin.getByRole("button", { name: "Το αναλαμβάνω" }).click();
  await expect(admin.getByRole("button", { name: "Το αφήνω για άλλον" })).toBeVisible();
  await admin.getByLabel("Σημείωση για την ομάδα").check();
  await admin.getByLabel("Κείμενο σημείωσης").fill("Να την πάρει η Μαρία");
  await admin.getByRole("button", { name: "Αποθήκευση σημείωσης" }).click();
  await expect(admin.locator(".inbox-entry[data-kind=note]").getByText("Να την πάρει η Μαρία")).toBeVisible();
  await admin.getByRole("button", { name: "Κλείσιμο", exact: true }).click();
  await expect(admin.getByRole("button", { name: "Άνοιξέ το ξανά" })).toBeVisible();
  await admin.getByRole("button", { name: "Άνοιξέ το ξανά" }).click();
  await admin.getByRole("button", { name: "Το αφήνω για άλλον" }).click();
  await expect(admin.getByRole("button", { name: "Το αναλαμβάνω" })).toBeVisible();
});

test("Α11 a payment is confirmed by hand after a question; no is no", async ({ as }) => {
  const { id } = await pro("pro3");
  const state = async () => (await must(root.from("subscriptions").select("payment_status").eq("professional_id", id).order("created_at", { ascending: false }).limit(1).single())).payment_status;
  await must(root.from("subscriptions").update({ payment_status: "pending" }).eq("professional_id", id).select("id"));
  const admin = await as("admin");
  await admin.goto("/admin?tab=professionals");
  const pay = admin.getByRole("button", { name: /Επιβεβαίωση πληρωμής: Άννα/ });
  await pay.click();
  await admin.getByRole("button", { name: "Άκυρο" }).click();
  expect(await state()).toBe("pending");
  await pay.click();
  await admin.getByRole("button", { name: "Ναι, πληρώθηκε" }).click();
  await expect.poll(state).not.toBe("pending");
  await expect(pay).toHaveCount(0);
});

test("Α12 a report goes through its steps and back", async ({ as }) => {
  const { id } = await pro("pro");
  const { uid } = await dbAs("customer");
  const report = await must(root.from("reports").insert({ reporter_id: uid, target_type: "professional", target_id: id, reason: "Δοκιμή", details: "Κουμπιά" }).select("id").single());
  const state = async () => (await must(root.from("reports").select("status").eq("id", report.id).single())).status;
  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await admin.getByRole("button", { name: "Όλες" }).click();
  // From each state: answer it, then bring it back
  for (const [name, status] of [["Έλεγχος", "reviewed"], ["Επαναφορά", "pending"], ["Επίλυση", "resolved"], ["Επαναφορά", "pending"], ["Απόρριψη", "dismissed"]] as const) {
    await admin.locator("main").getByRole("button", { name }).click();
    await expect.poll(state, `after ${name}`).toBe(status);
  }
});

test("Α13 the history shows what was done, filtered and page by page", async ({ as }) => {
  const admin = await as("admin");
  await admin.goto("/admin?tab=history");
  await expect(admin.getByText(/Δοκιμαστική ομάδα|Άλλη ομάδα/).first()).toBeVisible();
  for (const name of ["Προσωπικό", "Επαγγελματίες", "Άδειες", "Πληρωμές", "Αναφορές", "Κατηγορίες", "Ανακοινώσεις", "Ρυθμίσεις"]) {
    await admin.locator("main a[href*='tab=history']").filter({ hasText: new RegExp(`^${name}$`) }).click();
    await expect(admin).toHaveURL(/area=/);
    await expect(admin.getByRole("heading", { name: "Ιστορικό" }).first()).toBeVisible();
  }
});

test("Α14 no page of the staff scrolls sideways, on a computer or on a phone", async ({ as }) => {
  const page = await as("admin");
  // The list of the menu itself, so that a new page is measured too
  const tabs = [...readFileSync("components/admin/AdminNav.tsx", "utf8").matchAll(/\{ id: "(\w+)"/g)].map((m) => m[1]);
  expect(tabs.length).toBeGreaterThan(8);
  const wide: string[] = [];
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const tab of tabs) {
      await page.goto(`/admin?tab=${tab}`);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) wide.push(`${tab} at ${width}: ${over}`);
    }
  }
  expect(wide).toEqual([]);
});
