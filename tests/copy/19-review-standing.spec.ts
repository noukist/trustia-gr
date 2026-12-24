// Staff take a review down and put it back (migration 105), and every new
// review carries a first name and an initial (migration 106).
import { test, day, makeBooking, expect, root, must, cleanSlate, dbAs, visitor, customerId, pro, sawPhone, type Person } from "./lib";

test.beforeEach(cleanSlate);

async function reviewBy(who: Person, whom: Person, text: string, extra: Record<string, unknown> = {}) {
  return (await must(root.from("reviews").insert({
    professional_id: (await pro(whom)).id, customer_id: await customerId(who), rating: 1, type: "invitation", weight: 1, status: "active", text, ...extra,
  }).select("id").single()) as { id: string }).id;
}
const standing = async (id: string) =>
  must(root.from("reviews").select("status, removed_reason").eq("id", id).single()) as Promise<{ status: string; removed_reason: string | null }>;
const down = async (who: Person, id: string, reason = "spam", note?: string) =>
  (await (await dbAs(who)).rpc("staff_take_down_review", { p_review_id: id, p_reason: reason, p_note: note })).error?.message ?? "ok";
const back = async (who: Person, id: string) =>
  (await (await dbAs(who)).rpc("staff_restore_review", { p_review_id: id })).error?.message ?? "ok";
const count = async (whom: Person) =>
  (await must(root.from("professionals").select("review_count").eq("id", (await pro(whom)).id).single()) as { review_count: number }).review_count;
const told = async (who: Person, kind: string) =>
  must(root.from("notifications").select("title, body").eq("user_id", (await dbAs(who)).uid).eq("kind", kind).order("created_at", { ascending: false }));

test("Ζ21 the admin takes a reported review down, the customer learns why, and it comes back", async ({ as }) => {
  const id = await reviewBy("customer", "pro2", "Το κινητό του είναι στον τοίχο της πλατείας");
  const c2 = await dbAs("customer2");
  await must(c2.from("reports").insert({ reporter_id: c2.uid, target_type: "review", target_id: id, reason: "personal_info" }).select("id"));
  const before = await count("pro2");

  const admin = await as("admin");
  await admin.setViewportSize({ width: 375, height: 667 });
  await admin.goto("/admin?tab=reports");
  await admin.getByRole("button", { name: "Κατέβασε την κριτική" }).click();
  await expect(admin.getByLabel("Δείχνει προσωπικά στοιχεία")).toBeChecked(); // what the user reported
  await admin.getByLabel(/Σημείωση για το ιστορικό/).fill("Γράφει τηλέφωνο");
  await admin.getByRole("button", { name: "Ναι, κατέβασέ την" }).click();
  await expect(admin.getByText("Η κριτική κατέβηκε και ο πελάτης ενημερώθηκε.")).toBeInViewport(); // also on a small phone
  expect(await standing(id)).toEqual({ status: "removed", removed_reason: "personal_info" });
  expect(await count("pro2")).toBe(before - 1);
  expect(await must(root.from("reports").select("status").eq("target_id", id))).toEqual([{ status: "resolved" }]);
  expect((await told("customer", "review_down"))[0].body).toContain("δείχνει προσωπικά στοιχεία");

  // Gone for everybody; the person who wrote it reads the reason in place of the button
  const slug = (await pro("pro2")).slug;
  const mine = await as("customer");
  await mine.goto(`/professional/${slug}`);
  await expect(mine.getByText("Κατεβάσαμε την κριτική σου. Λόγος: δείχνει προσωπικά στοιχεία.").first()).toBeVisible();
  await expect(mine.getByText("στον τοίχο της πλατείας")).toHaveCount(0);

  await admin.goto("/admin?tab=history&area=review");
  await expect(admin.getByText("Κατέβηκε κριτική για").first()).toBeVisible();
  await expect(admin.getByText("Γράφει τηλέφωνο").first()).toBeVisible();

  // The way back, from the settled reports
  await admin.goto("/admin?tab=reports");
  await admin.getByRole("button", { name: "Όλες" }).click();
  await admin.getByRole("button", { name: "Βάλε την πίσω" }).click();
  await expect(admin.getByText("Η κριτική φαίνεται ξανά στο site.")).toBeVisible();
  expect(await standing(id)).toEqual({ status: "active", removed_reason: null });
  expect(await count("pro2")).toBe(before);
  expect(await told("customer", "review_back")).toHaveLength(1);
  await mine.reload();
  await expect(mine.getByText("στον τοίχο της πλατείας")).toBeVisible();
});

test("Χ59 only staff with the right, never for themselves, only with a reason of the policy", async () => {
  const id = await reviewBy("customer", "pro2", "Κείμενο");
  const downs = (await told("customer", "review_down")).length, backs = (await told("customer", "review_back")).length;
  for (const who of ["customer", "customer2", "pro", "pro2"] as Person[]) {
    expect(await down(who, id), who).toBe("not_allowed");
    expect(await back(who, id), who).toBe("not_allowed");
  }
  expect((await visitor().rpc("staff_take_down_review", { p_review_id: id, p_reason: "spam" })).error).not.toBeNull();
  for (const reason of ["bad_review", "other", ""]) expect(await down("admin", id, reason)).toBe("bad_reason");
  expect(await down("admin", id, "spam", "α".repeat(501))).toBe("too_long");
  expect(await back("admin", id)).toBe("review_changed"); // it is not down
  // Around the function there is no way, not even for a Global admin: no history would be left
  const admin = await dbAs("admin");
  expect((await admin.from("reviews").update({ status: "removed" }).eq("id", id)).error?.message).toBe("use_staff_take_down_review");
  expect((await standing(id)).status).toBe("active");

  // Two at the same moment: one of them does it, and the customer is told once
  const both = await Promise.all([down("admin", id), down("admin", id)]);
  expect(both.sort()).toEqual(["ok", "review_changed"]);

  // Down and up again and again: the customer hears of each once a day, the history has them all
  for (let i = 0; i < 3; i++) { expect(await back("admin", id)).toBe("ok"); expect(await down("admin", id)).toBe("ok"); }
  const kinds = async (kind: string) => (await told("customer", kind)).length;
  expect([await kinds("review_down") - downs, await kinds("review_back") - backs]).toEqual([1, 1]);
  expect(await must(root.from("audit_log").select("action").eq("target_id", id))).toHaveLength(7);

  // A Global admin who is the professional, or wrote the review, leaves it to somebody else
  const adminId = admin.uid, boss = await pro("pro2");
  await must(root.from("professionals").update({ user_id: adminId }).eq("id", boss.id).select("id"));
  try { expect(await back("admin", id)).toBe("own_profile"); }
  finally { await must(root.from("professionals").update({ user_id: boss.user_id }).eq("id", boss.id).select("id")); }
  const own = await reviewBy("admin", "pro", "Δική μου");
  expect(await down("admin", own)).toBe("own_review");
});

test("Χ60 a member of a group decides only for the categories of the group", async () => {
  const electric = await reviewBy("customer", "pro2", "Για ηλεκτρολόγο"), water = await reviewBy("customer", "pro", "Για υδραυλικό");
  const admin = await dbAs("admin"), helper = await dbAs("newcomer");
  const group = await must(root.from("roles").insert({ name: "Κριτικές δοκιμής" }).select("id").single()) as { id: string };
  try {
    await must(root.from("role_permissions").insert({ role_id: group.id, permission: "reports.handle", scope_type: "category", scope_id: "electrician" }).select("role_id"));
    await must(root.from("user_roles").insert({ role_id: group.id, user_id: helper.uid }).select("role_id"));
    expect(await down("newcomer", water)).toBe("not_allowed");
    expect(await down("newcomer", electric)).toBe("ok");
    expect(await back("newcomer", electric)).toBe("ok");
    expect(admin.uid).not.toBe(helper.uid);
  } finally {
    await root.from("user_roles").delete().eq("role_id", group.id);
    await root.from("role_permissions").delete().eq("role_id", group.id);
    await root.from("roles").delete().eq("id", group.id);
  }
});

test("Χ61 a review that is down cannot be changed, deleted or replaced by its author", async () => {
  const id = await reviewBy("customer", "pro2", "Προσβολή");
  expect(await down("admin", id, "inappropriate")).toBe("ok");
  const me = await dbAs("customer");
  await me.from("reviews").update({ text: "Άλλο" }).eq("id", id);
  await me.from("reviews").delete().eq("id", id);
  await me.from("reviews").delete().eq("customer_id", await customerId("customer"));
  expect((await me.from("reviews").insert({ professional_id: (await pro("pro2")).id, customer_id: await customerId("customer"), rating: 1, text: "Ξανά", type: "user", weight: 0.5 })).error).not.toBeNull();
  const rows = await must(root.from("reviews").select("status, text").eq("customer_id", await customerId("customer")));
  expect(rows).toEqual([{ status: "removed", text: "Προσβολή" }]);
  // Why it is down, only its author learns
  const p = { p_professional_id: (await pro("pro2")).id };
  expect((await me.rpc("my_review_down", p)).data).toBe("inappropriate");
  for (const who of ["customer2", "pro2"] as Person[]) expect((await (await dbAs(who)).rpc("my_review_down", p)).data, who).toBeNull();
});

test("Π48 the review window says which name will show, and that name shows", async ({ as }) => {
  const page = await as("customer");
  await sawPhone("customer", "pro2");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Γράψε κριτική" }).first().click();
  const box = page.getByRole("dialog");
  await expect(box.getByText("Δίπλα στην κριτική θα φαίνεται:")).toContainText("Μαρία Π.");
  await box.getByRole("radio", { name: "5 αστέρια" }).click();
  await box.getByLabel(/κριτική/i).last().fill("Πολύ καλή δουλειά");
  await box.getByRole("button", { name: /Δημοσίευση/ }).click();
  const card = page.locator("article", { hasText: "Πολύ καλή δουλειά" });
  await expect(card.getByText("Μαρία Π.")).toBeVisible();
  // What a stranger gets: the short name, and the full name nowhere in the page or its data
  const html = await (await fetch(page.url())).text();
  expect(html).toContain("Μαρία Π.");
  expect(html).not.toContain("Μαρία Πελάτη");
});

test("Χ62 nobody chooses the name, contact details never become one, and it goes with the account", async () => {
  const me = await dbAs("customer"), id = await customerId("customer"), p = (await pro("pro2")).id;
  await sawPhone("customer", "pro2");
  await must(me.from("reviews").insert({ professional_id: p, customer_id: id, rating: 5, type: "user", weight: 0.5, author_name: "Ο Πρωθυπουργός" }).select("id"));
  const name = async () => (await must(root.from("reviews").select("author_name").eq("customer_id", id).single()) as { author_name: string | null }).author_name;
  expect(await name()).toBe("Μαρία Π.");
  await me.from("reviews").update({ author_name: "Άλλος", rating: 4 }).eq("customer_id", id);
  expect(await name()).toBe("Μαρία Π.");
  try {
    for (const [full, short] of [["maria@trustia.test", null], ["6900000000", null], ["www.maria.gr", null], ["  ", null], ["Trustia", null], ["Ομάδα ΤRUSΤΙΑ", null], ["Τρουστία", null], ["ＷＷＷ．x．gr", null], ["Μα\u200bρία Πελάτη", "Μαρία Π."], ["Admin", null], ["Μαρία", "Μαρία"], ["Άννα Μαρία  Λου", "Άννα Λ."]] as const) {
      await must(root.from("customers").update({ display_name: full }).eq("id", id).select("id"));
      expect((await me.rpc("my_review_name")).data, full).toBe(short);
    }
    await must(root.from("customers").update({ deleted_at: new Date().toISOString() }).eq("id", id).select("id"));
    expect(await name()).toBeNull();
  } finally {
    await must(root.from("customers").update({ display_name: "Μαρία Πελάτη", deleted_at: null }).eq("id", id).select("id"));
  }
});

test("Ζ26 a review of a booking is taken down: the booking gives the reason and no thanks, until it is back", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const id = await reviewBy("customer", "pro2", "Είναι απατεώνας", { type: "verified", weight: 2, booking_id: b.id });
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByRole("heading", { name: "Ευχαριστούμε για την κριτική!" })).toBeVisible();

  expect(await down("admin", id, "inappropriate")).toBe("ok");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Κατεβάσαμε την κριτική σου" })).toBeVisible();
  await expect(page.getByText("Λόγος: προσβλητικό ή ακατάλληλο κείμενο.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Γράψε μας αν διαφωνείς" })).toBeVisible();
  await expect(page.getByText("Ευχαριστούμε για την κριτική!")).toHaveCount(0);
  // The other side only hears about its own profile, not why the customer's words went
  const other = await as("pro2");
  await other.goto(`/bookings/${b.id}`);
  await expect(other.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(other.getByText("Κατεβάσαμε")).toHaveCount(0);

  expect(await back("admin", id)).toBe("ok");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ευχαριστούμε για την κριτική!" })).toBeVisible();
});
