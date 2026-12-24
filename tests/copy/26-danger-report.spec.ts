// =============================================================
// tests/copy/26-danger-report.spec.ts: anybody can report, danger comes first
// =============================================================
// Migration 151. A visitor reports without an account, and a report of
// danger reaches every member of staff who can act, at once.
// =============================================================

import { test, expect, root, must, cleanSlate, dbAs, visitor, pro, customerId, type Person } from "./lib";

const clear = async () => {
  await must(root.from("notifications").delete().eq("kind", "danger_report").select("id"));
  await must(root.from("reports").delete().neq("reason", "").select("id"));
  await must(root.from("push_devices").delete().like("endpoint", "%copy-danger").select("id"));
};
test.beforeEach(async () => { await cleanSlate(); await clear(); });
test.afterAll(clear);

// The phone is told only when there is one (migration 118)
const phoneOf = (user_id: string) =>
  must(root.from("push_devices").upsert({ user_id, endpoint: "https://web.push.apple.com/copy-danger", p256dh: "A".repeat(87), auth: "b".repeat(22) }, { onConflict: "endpoint" }).select("id"));

const idOf = async (who: Person) => (await pro(who)).id as string;
type Db = ReturnType<typeof visitor>;
const send = async (db: Db, p_id: string, p_reason = "danger", rest: object = {}) =>
  (await db.rpc("submit_report", { p_type: "professional", p_id, p_reason, ...rest })).error?.message ?? "ok";
const alerts = async () =>
  must(root.from("notifications").select("user_id, title, body, link, email_status, push_status").eq("kind", "danger_report").order("created_at"));

test("Ε50 a visitor reports danger: the numbers of the police first, then the admin knows at once", async ({ page, as }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Αναφορά" }).first().click();
  const box = page.getByRole("dialog");
  await box.getByText("Κινδύνεψε ή κινδυνεύει κάποιος").click();
  await expect(box.getByRole("link", { name: "112" })).toHaveAttribute("href", "tel:112");
  await box.getByLabel(/Πες μας περισσότερα/).fill("Με απείλησε μέσα στο σπίτι");
  await box.getByLabel(/Το email σου/).fill("δεν είναι email");
  await box.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(box.getByText("Κοίτα ξανά το email")).toBeVisible();
  await box.getByLabel(/Το email σου/).fill("Episkeptis@trustia.test");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/report-form.png` });
  await box.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(box.getByText("Η αναφορά σου στάλθηκε")).toBeVisible();
  await expect(box.getByText("Η αναφορά ειδοποιεί εμάς")).toBeVisible(); // the numbers stay after it is sent
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/report-sent.png` });

  const boss = (await dbAs("admin")).uid;
  const sent = await alerts();
  expect(sent.map((a) => a.user_id)).toContain(boss);
  expect(sent[0].link).toBe("/admin?tab=reports");
  expect(sent[0].body).not.toContain("απείλησε"); // the words of a stranger stay in the admin

  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await expect(admin.getByText("Κίνδυνος για άνθρωπο")).toBeVisible();
  await expect(admin.getByText("Με απείλησε μέσα στο σπίτι")).toBeVisible();
  await expect(admin.getByRole("link", { name: "episkeptis@trustia.test" })).toBeVisible();
  await expect(admin.getByText("στην αστυνομία (100)")).toBeVisible();
  if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/report-admin.png` });
});

test("Ε52 danger under a review: the same numbers, the same alert", async ({ page }) => {
  const { id, slug } = await pro("pro2");
  await must(root.from("reviews").insert({ professional_id: id, customer_id: await customerId("customer"), rating: 1, type: "user", weight: 0.5, status: "active", text: "Ξέρω πού μένει" }).select("id"));
  await page.goto(`/professional/${slug}`);
  await page.locator("article", { hasText: "Ξέρω πού μένει" }).getByRole("button", { name: "Αναφορά" }).click();
  const box = page.getByRole("dialog");
  await expect(box.getByRole("link", { name: "112" })).toHaveCount(0);
  await box.getByText("Κινδύνεψε ή κινδυνεύει κάποιος").click();
  await expect(box.getByRole("link", { name: "112" })).toBeVisible();
  await box.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(box.getByText("Η αναφορά σου στάλθηκε")).toBeVisible();
  expect((await alerts())[0].body).toContain("σε κριτική για");
});

test("Ε51 in English, about one's own details, without an email", async ({ page }) => {
  await page.goto(`/en/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Report" }).first().click();
  const box = page.getByRole("dialog");
  await box.getByText("These are my details").click();
  await expect(box.getByText("Is somebody in danger right now?")).toHaveCount(0);
  await box.getByRole("button", { name: /Send the report/ }).click();
  await expect.poll(async () => (await must(root.from("reports").select("reason, reporter_id, reporter_email")))).toEqual([{ reason: "identity", reporter_id: null, reporter_email: null }]);
  expect(await alerts()).toEqual([]);
});

test("Χ73 a first report of danger is never lost, many about one person are one alert", async () => {
  const [one, two] = [await idOf("pro"), await idOf("pro2")];
  const db = visitor();
  // The shared limit of the visitors is full, with other reasons
  await must(root.from("reports").insert(Array.from({ length: 60 }, () => ({ target_type: "professional", target_id: two, reason: "spam" }))).select("id"));
  expect(await send(db, two, "spam")).toBe("too_many_now");
  expect(await send(db, two)).toBe("ok");
  const staff = (await alerts()).length;
  expect(staff).toBeGreaterThan(0);

  // Twenty-four more: twenty are kept, nobody is told off, no second alert
  for (let i = 0; i < 24; i++) expect(await send(db, two)).toBe("ok");
  expect(await must(root.from("reports").select("id").eq("reason", "danger"))).toHaveLength(20);
  expect(await alerts()).toHaveLength(staff);
  // Somebody else in the meantime
  expect(await send(db, one)).toBe("ok");
  expect(await alerts()).toHaveLength(staff * 2);
  // Settled, and it happens again
  await must(root.from("reports").update({ status: "dismissed" }).eq("target_id", two).select("id"));
  expect(await send(db, two)).toBe("ok");
  expect(await alerts()).toHaveLength(staff * 3);
});

test("Χ74 a signed-in person at their limit can still report danger, once", async () => {
  const [one, two] = [await idOf("pro"), await idOf("pro2")];
  const db = await dbAs("customer");
  await must(root.from("reports").insert(Array.from({ length: 10 }, () => ({ reporter_id: db.uid, target_type: "professional", target_id: crypto.randomUUID(), reason: "spam" }))).select("id"));
  expect(await send(db, one, "spam")).toBe("too_many");
  await must(root.from("reports").insert({ reporter_id: db.uid, target_type: "professional", target_id: two, reason: "spam" }).select("id"));
  expect(await send(db, two)).toBe("ok"); // the open one was about something else
  expect(await send(db, two)).toBe("already_reported");
  expect(await must(root.from("reports").select("reporter_id").eq("reason", "danger"))).toEqual([{ reporter_id: db.uid }]);
});

test("Χ75 after ten alerts in an hour the emails stop, the phone does not", async () => {
  const boss = (await dbAs("admin")).uid;
  await phoneOf(boss);
  const mine = async () => (await alerts()).filter((a) => a.user_id === boss);
  await must(root.from("notifications").insert(Array.from({ length: 10 }, (_, i) => ({ user_id: boss, title: `${i}`, body: "x", link: "/admin?tab=reports", kind: "danger_report", email_status: "skipped", push_status: "skipped" }))).select("id"));
  expect(await send(visitor(), await idOf("pro"))).toBe("ok");
  expect((await mine()).at(-1)).toMatchObject({ body: expect.stringContaining("πολλές αναφορές"), email_status: "pending" });
  expect(await send(visitor(), await idOf("pro2"))).toBe("ok");
  const last = (await mine()).at(-1)!;
  expect(last.email_status).toBe("skipped");
  expect(last.push_status).toBe("pending");
});

test("Χ75β about twenty emails about danger in a day, then only the site and the phone; visitors have a limit together", async () => {
  const boss = (await dbAs("admin")).uid, hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();
  const last = async () => (await alerts()).filter((a) => a.user_id === boss).at(-1)!;
  const sent = (count: number, email_status: string) => must(root.from("notifications").insert(Array.from({ length: count }, (_, i) => (
    { user_id: boss, title: `${i}`, body: "x", link: "/admin?tab=reports", kind: "danger_report", email_status, push_status: "skipped", created_at: hours(5) }))).select("id"));
  await phoneOf(boss);
  // Many alerts without an email do not count
  await sent(30, "skipped"); await sent(10, "sent");
  expect(await send(visitor(), await idOf("pro"))).toBe("ok");
  expect(await last()).toMatchObject({ body: expect.not.stringContaining("πολλές αναφορές"), email_status: "pending" });
  await sent(10, "sent");
  expect(await send(visitor(), await idOf("pro2"))).toBe("ok");
  expect((await last()).email_status).toBe("skipped");
  expect((await last()).push_status).toBe("pending");

  await must(root.from("reports").insert(Array.from({ length: 58 }, () => ({ target_type: "professional", target_id: crypto.randomUUID(), reason: "danger", created_at: hours(0.5) }))).select("id"));
  expect(await send(visitor(), await idOf("pro3"))).toBe("too_many_now");
  expect(await send(await dbAs("customer"), await idOf("pro3"))).toBe("ok"); // whoever is signed in is still heard
});

test("Χ76 only known reasons and things that exist, and no way in beside it", async () => {
  const db = visitor(), id = await idOf("pro2");
  expect(await send(db, id, "nonsense")).toBe("not_allowed");
  expect(await send(db, crypto.randomUUID())).toBe("not_found");
  expect((await db.rpc("submit_report", { p_type: "booking", p_id: id, p_reason: "danger" })).error?.message).toBe("not_allowed");
  expect(await send(db, id, "spam", { p_email: "a@b.gr,c@d.gr" })).toContain("reports_reporter_email_valid");
  expect((await db.from("reports").insert({ target_type: "professional", target_id: id, reason: "danger" })).error).not.toBeNull();
  const me = await dbAs("customer");
  expect((await me.from("reports").insert({ target_type: "professional", target_id: id, reason: "danger" })).error).not.toBeNull(); // not without a name
  expect((await db.from("reports").select("id")).data ?? []).toEqual([]);
  expect((await db.rpc("staff_reports")).error).not.toBeNull();
});
