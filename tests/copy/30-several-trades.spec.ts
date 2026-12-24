// One profile, several trades (migrations 160 to 162): found in all of them,
// a licence for each, and the review knows by itself what it is about
import { test, expect, pro, root, must, cleanSlate, dbAs, hasMigration, customerId, makeBooking, visitor, PASSWORD, PEOPLE } from "./lib";

test.skip(!hasMigration("162"), "several trades come with migrations 160 to 162");

const trades = async (id: string) => (await must(root.from("professionals").select("category_ids").eq("id", id).single())).category_ids as string[];
/** Anna, cleaner (contact only), also paints and is an electrician */
const more = async (extra: string[]) => must((await dbAs("pro3")).rpc("set_my_trades", { p_extra: extra }).select().then((r) => ({ data: true, error: r.error })));
/** Opens the number as the button does: first the number itself, then the line about it (without a trade, as the older site) */
const look = async (who: "customer" | "customer2", id: string, trade?: string) => {
  const db = await dbAs(who);
  expect((await db.rpc("reveal_phone", { p_professional_id: id })).error).toBeNull();
  expect((await db.rpc("increment_phone_reveal", { prof_id: id, ...(trade && { p_trade: trade }) })).error).toBeNull();
};

test.beforeEach(async () => {
  await cleanSlate();
  await must(root.from("audit_log").delete().eq("action", "professional.trades").select("id"));
  await must(root.from("person_events").delete().eq("type", "phone_revealed").select("id"));
  await must(root.from("professional_licences").delete().neq("category_id", "").select("category_id"));
  for (const p of ["pro", "pro2", "pro3"] as const) {
    const { id, category_id } = await pro(p);
    await must(root.from("professionals").update({ category_ids: [category_id] }).eq("id", id).select("id"));
  }
});
test.afterAll(async () => {
  const { id, category_id } = await pro("pro3");
  await must(root.from("professionals").update({ category_ids: [category_id] }).eq("id", id).select("id"));
});

test("Ψ1 a cleaner adds painter in the dashboard and is found as both, on one card with both names", async ({ as, page }) => {
  const anna = await as("pro3");
  await anna.goto("/dashboard?tab=profile");
  await anna.locator("#more-trades").selectOption("painter");
  await anna.locator("#more-trades").selectOption("electrician");
  await anna.getByRole("button", { name: "Αποθήκευση επαγγελμάτων" }).click();
  await expect(anna.locator("#trades").getByText("Αποθηκεύτηκε", { exact: true })).toBeVisible();
  // Electricians need a licence, painters do not
  await expect(anna.locator("#licence-number-electrician")).toBeVisible();
  await expect(anna.locator("#licence-number-painter")).toHaveCount(0);

  const { id, slug } = await pro("pro3");
  expect((await trades(id)).sort()).toEqual(["electrician", "house-cleaning", "painter"]);
  for (const trade of ["painter", "house-cleaning"]) {
    await page.goto(`/services?category=${trade}`);
    const card = page.locator("article", { has: page.locator(`a[href*="/professional/${slug}?trade=${trade}"]`) });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Κάνει και:");
  }
  await page.goto("/services?category=plumber");
  await expect(page.locator(`a[href*="/professional/${slug}"]`)).toHaveCount(0);
  // In words, too
  await page.goto(`/services?q=${encodeURIComponent("ελαιοχρωματιστής")}`);
  await expect(page.locator(`a[href*="/professional/${slug}?trade=painter"]`)).toHaveCount(1);
  // One address for Google
  await page.goto(`/professional/${slug}?trade=painter`);
  expect(await page.locator("link[rel=canonical]").getAttribute("href")).toMatch(new RegExp(`/professional/${slug}$`));
});

test("Ψ2 nobody gets a trade in another way, or one that does not exist", async () => {
  const anna = await dbAs("pro3"), { id } = await pro("pro3");
  await anna.from("professionals").update({ category_ids: ["house-cleaning", "plumber"], category_id: "plumber" }).eq("id", id);
  expect(await trades(id)).toEqual(["house-cleaning"]);
  expect((await anna.rpc("set_my_trades", { p_extra: ["astronaut"] })).error?.message).toBe("unknown_category");
  expect((await (await dbAs("customer")).rpc("set_my_trades", { p_extra: ["painter"] })).error?.message).toBe("not_yours");
  expect((await visitor().rpc("set_my_trades", { p_extra: ["painter"] })).error).not.toBeNull();
  // Twice the same, the main one again, nothing: still a clean list
  await more(["painter", "painter", "house-cleaning"]);
  expect(await trades(id)).toEqual(["house-cleaning", "painter"]);
  // Two trades cost what one costs
  expect((await must(root.from("professionals").select("tier").eq("id", id).single())).tier).toBe("light");
  // Not without end
  let last = "";
  for (let i = 0; i < 25 && !last; i++) last = (await anna.rpc("set_my_trades", { p_extra: i % 2 ? ["painter"] : [] })).error?.message ?? "";
  expect(last).toBe("too_many");
});

test("Ψ3 the search follows to the phone number, and the review says it by itself", async ({ as }) => {
  await more(["painter", "electrician"]);
  const { id, slug } = await pro("pro3");
  const maria = await as("customer");
  await maria.goto("/services?category=painter");
  await maria.locator(`a[href*="/professional/${slug}"]`).first().click();
  await maria.waitForURL(/trade=painter/);
  await maria.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  await expect(maria.locator("a[href^='tel:']:visible").first()).toBeVisible();
  await expect.poll(async () => (await must(root.from("person_events").select("details").eq("type", "phone_revealed").eq("professional_id", id)))
    .map((e) => e.details.trade)).toEqual(["painter"]);

  // Another day, straight to the profile: no trade in the address
  await maria.goto(`/professional/${slug}`);
  await maria.getByRole("button", { name: "Γράψε κριτική" }).first().click();
  const form = maria.getByRole("dialog");
  await expect(form.getByText("Ελαιοχρωματιστής")).toBeVisible();
  await form.getByRole("radio", { name: "5 αστέρια" }).click();
  await form.getByRole("button", { name: /Δημοσίευση/ }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("type, category_id").eq("professional_id", id))))
    .toEqual([{ type: "phone", category_id: "painter" }]); // a phone number seen is not a verified job
  await maria.goto(`/professional/${slug}`);
  await expect(maria.locator("article", { hasText: "για: Ελαιοχρωματιστής" })).toHaveCount(1);
});

test("Ψ4 one press corrects it or leaves it out; without a search nothing shows and nothing is guessed", async ({ as }) => {
  await more(["painter", "electrician"]);
  const { id, slug } = await pro("pro3");
  const c2 = await dbAs("customer2");
  await look("customer", id, "painter");
  await look("customer2", id);

  const maria = await as("customer");
  await maria.goto(`/professional/${slug}`);
  await maria.getByRole("button", { name: "Γράψε κριτική" }).first().click();
  const form = maria.getByRole("dialog");
  await form.getByRole("button", { name: "Αλλαγή" }).click();
  await form.getByRole("button", { name: "Ηλεκτρολόγος" }).click();
  await form.getByRole("radio", { name: "4 αστέρια" }).click();
  await form.getByRole("button", { name: /Δημοσίευση/ }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("category_id"))).map((r) => r.category_id)).toEqual(["electrician"]);

  // Everyone reads it, so it can be left out, and the database does not put it back
  await must(root.from("reviews").delete().eq("professional_id", id).select("id"));
  await maria.goto(`/professional/${slug}`);
  await maria.getByRole("button", { name: "Γράψε κριτική" }).first().click();
  await form.getByRole("button", { name: "Αλλαγή" }).click();
  await form.getByRole("button", { name: "Να μη φαίνεται" }).click();
  await expect(form.getByText("Δεν θα φαίνεται για ποια δουλειά ήταν.")).toBeVisible();
  await form.getByRole("radio", { name: "4 αστέρια" }).click();
  await form.getByRole("button", { name: /Δημοσίευση/ }).click();
  await expect.poll(async () => (await must(root.from("reviews").select("category_id"))).map((r) => r.category_id)).toEqual([null]);

  const other = await as("customer2");
  await other.goto(`/professional/${slug}`);
  await other.getByRole("button", { name: "Γράψε κριτική" }).first().click();
  await other.waitForLoadState("networkidle");
  await expect(other.getByRole("dialog").getByText("Για:")).toHaveCount(0);
  // A trade that the professional does not have is not believed, and it cannot change later
  await must(c2.from("reviews").insert({ professional_id: id, customer_id: await customerId("customer2"), rating: 5, type: "user", category_id: "plumber" }).select("id"));
  await must(c2.from("reviews").update({ category_id: "painter" }).eq("customer_id", await customerId("customer2")).select("id"));
  expect((await must(root.from("reviews").select("category_id").eq("customer_id", await customerId("customer2")).single())).category_id).toBeNull();
});

test("Ψ5 a booking keeps the trade, and its verified review takes it", async () => {
  await must((await dbAs("pro2")).rpc("set_my_trades", { p_extra: ["painter"] }).then((r) => ({ data: true, error: r.error })));
  const { id } = await pro("pro2"), c = await dbAs("customer");
  const trade = async (extra: object) => {
    const b = await makeBooking("customer", "pro2", extra as Record<string, unknown>);
    return { id: b.id, category_id: (b as unknown as { category_id: string | null }).category_id };
  };
  expect((await trade({})).category_id).toBeNull();
  expect((await trade({ category_id: "plumber" })).category_id).toBeNull();
  const done = await trade({ category_id: "painter", status: "completed" });
  expect(done.category_id).toBe("painter");
  await c.from("bookings").update({ category_id: "electrician" }).eq("id", done.id);
  expect((await must(root.from("bookings").select("category_id").eq("id", done.id).single())).category_id).toBe("painter");
  // The form asks this, and saves what it showed
  expect(await must(c.rpc("my_trade_with", { p_professional_id: id, p_booking_id: done.id }))).toBe("painter");
  await must(c.from("reviews").insert({ professional_id: id, customer_id: await customerId("customer"), booking_id: done.id, rating: 5, type: "verified", category_id: "painter" }).select("id"));
  expect(await must(root.from("reviews").select("type, category_id").single())).toEqual({ type: "verified", category_id: "painter" });
  // With one trade there is nothing to ask or to know
  expect(((await makeBooking("customer", "pro")) as unknown as { category_id: string }).category_id).toBe("plumber");
});

test("Ψ6 the professional sees how many found them as what, never who, and nobody else sees it", async ({ as }) => {
  await more(["painter"]);
  const { id } = await pro("pro3");
  for (const [who, trade] of [["customer", "painter"], ["customer2", "painter"], ["customer", "house-cleaning"]] as const)
    await look(who, id, trade);
  // The same day: one line for each person, and the last search counts
  const finds = await must((await dbAs("pro3")).rpc("my_trade_finds")) as { category_id: string | null; people: number | null }[];
  // Under 5 there is no number, and the lines are the same before anybody comes: one visitor cannot be recognised
  const lines = () => Object.fromEntries(finds.map((f) => [f.category_id ?? "unknown", f.people]));
  expect(lines()).toEqual({ painter: null, "house-cleaning": null, unknown: null });
  // Five more painters' visitors: with the one above, six people
  const five = await Promise.all([1, 2, 3, 4, 5].map((n) => root.auth.admin.createUser({ email: `finds-${n}-${Date.now()}@example.test`, password: PASSWORD, email_confirm: true })));
  try {
    await must(root.from("person_events").insert(five.map((u) => ({ user_id: u.data.user!.id, type: "phone_revealed", professional_id: id, details: { trade: "painter" } }))).select("id"));
    const now = await must((await dbAs("pro3")).rpc("my_trade_finds")) as typeof finds;
    expect(Object.fromEntries(now.map((f) => [f.category_id ?? "unknown", f.people]))).toEqual({ painter: 6, "house-cleaning": null, unknown: null });
  } finally {
    await Promise.all(five.map((u) => root.auth.admin.deleteUser(u.data.user!.id)));
  }
  expect(Object.keys(finds[0]).sort()).toEqual(["category_id", "people"]);
  expect(await must((await dbAs("customer")).rpc("my_trade_finds"))).toEqual([]);
  expect((await visitor().rpc("my_trade_finds")).error).not.toBeNull();
  expect((await visitor().rpc("my_trade_with", { p_professional_id: id })).error).not.toBeNull();
  const anna = await as("pro3");
  await anna.goto("/dashboard?tab=profile");
  await expect(anna.locator("#trades")).toContainText("Τι έψαχναν όσοι σε βρήκαν");
  await expect(anna.locator("#trades")).toContainText("λιγότεροι από 5");
});

test("Ψ7 a licence for each trade: staff of one trade answers for that trade only", async () => {
  await more(["electrician", "plumber"]);
  const { id } = await pro("pro3");
  const anna = await dbAs("pro3"), admin = await dbAs("admin"), member = await dbAs("customer2");
  const declare = (trade: string | null) => anna.rpc("declare_licence", { p_number: `Α-${trade}`, p_issuer: "Περιφέρεια", ...(trade && { p_category_id: trade }) });
  for (const t of ["electrician", "plumber"]) expect((await declare(t)).error).toBeNull();
  expect((await declare("hvac")).error?.message).toBe("unknown_category");

  const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: `Άδειες ${Date.now()}`, p_description: "", p_grants: [
    { permission: "pros.view", scopeType: "category", scopeId: "electrician" }, { permission: "licences.check", scopeType: "category", scopeId: "electrician" }] })) as string;
  try {
    await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }));
    expect((await must(member.rpc("licences_to_check")) as { category_id: string }[]).map((l) => l.category_id)).toEqual(["electrician"]);
    const name = (await must(root.from("professionals").select("first_name, last_name").eq("id", id).single()));
    const answer = (trade: string | null) => member.rpc("check_licence", { p_professional_id: id, p_number: `Α-${trade}`, p_name: `${name.first_name} ${name.last_name}`, p_ok: true, ...(trade && { p_category_id: trade }) });
    expect((await answer("plumber")).error?.message).toBe("not_allowed");
    expect((await answer(null)).error?.message).toBe("not_allowed"); // the main trade is a cleaner
    expect((await answer("electrician")).error).toBeNull();
    // The person herself is looked after by whoever has cleaners: no new rights over her profile
    expect((await must(member.rpc("professional_contacts")) as { id: string }[]).map((p) => p.id)).not.toContain(id);
  } finally {
    await admin.rpc("remove_staff_member", { p_user_id: member.uid, p_role_id: group });
    await admin.rpc("delete_staff_group", { p_id: group });
  }
  const shown = await must(visitor().rpc("public_licences", { p_professional_id: id })) as { category_id: string; status: string }[];
  expect(Object.fromEntries(shown.map((l) => [l.category_id, l.status]))).toEqual({ electrician: "verified", plumber: "declared" });
  // Without the trade its licence does not show; it is still there if the trade comes back
  await more(["plumber"]);
  expect((await must(visitor().rpc("public_licences", { p_professional_id: id })) as { category_id: string }[]).map((l) => l.category_id)).toEqual(["plumber"]);
});

test("Ψ8 whoever signs in to see the number comes back with what they were searching for", async ({ page }) => {
  await more(["painter"]);
  const { slug } = await pro("pro3");
  await page.goto(`/professional/${slug}?trade=painter`);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  const link = page.getByRole("dialog").locator('a[href*="/login?next="]');
  expect(decodeURIComponent((await link.getAttribute("href"))!)).toContain(`/professional/${slug}?trade=painter`);
  // The same with Google, which leaves the site: the way back waits in a cookie
  await page.route(/auth\/v1\/authorize/, (route) => route.fulfill({ body: "Google" }));
  await page.getByRole("dialog").getByRole("button", { name: /Google/ }).click();
  await page.waitForURL(/authorize/);
  const cookie = (await page.context().cookies("http://localhost:3100")).find((x) => x.name === "trustia_next");
  expect(decodeURIComponent(cookie!.value)).toBe(`/professional/${slug}?trade=painter`);
  await page.goto(`/login?next=${encodeURIComponent(`/professional/${slug}?trade=painter`)}`);
  await page.locator("input[type=email]").fill(PEOPLE.customer.email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(new RegExp(`/professional/${slug}\\?trade=painter`));
});

test("Ψ9 other trades are chosen in the registration, and are kept with the other answers", async ({ page }) => {
  const email = `polytexnitis.${Date.now()}@trustia.test`, phone = `21${String(Date.now()).slice(-8)}`;
  expect((await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).error).toBeNull();
  await page.goto("/register/professional");
  await expect(page.locator("#more-trades"), "only after the main one").toHaveCount(0);
  await page.getByRole("button", { name: "Ελαιοχρωματιστής" }).click();
  await page.locator("#more-trades").selectOption("electrician");
  const price = page.getByText("Η συνδρομή σου γίνεται");
  await expect(price, "painter and electrician are in one price group").toHaveCount(0);
  await page.locator("#more-trades").selectOption("house-cleaning");
  await expect(price).toContainText(/117\s€ για 12 μήνες, αντί για 84\s€/);
  await page.getByRole("button", { name: /^Αφαίρεση: Καθαρ/ }).click();
  const next = page.getByRole("button", { name: "Επόμενο" });
  for (let i = 0; i < 2; i++) await next.click();
  await page.getByLabel("Όνομα *").fill("Πάνος");
  await page.getByLabel("Επώνυμο *").fill("Πολυτεχνίτης");
  await page.getByLabel("Τηλέφωνο *").fill(phone);
  await page.getByPlaceholder("π.χ. Θεσσαλονίκη").fill("Λάρισα");
  await next.click();
  await expect(page.getByText("Κάνεις και", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Συνέχεια με λογαριασμό" }).click();
  await page.waitForURL(/\/register\?next=/);
  await page.locator('a[href*="/login?next="]').click();
  await page.waitForURL(/\/login\?next=/);
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/register\/professional/);
  await page.getByRole("checkbox", { name: /ευθύνομαι εγώ/ }).check();
  await page.getByRole("button", { name: "Φτιάξε το προφίλ μου" }).click();
  await expect(page).toHaveURL(/dashboard/);
  const row = await must(root.from("professionals").select("id, category_ids").eq("phone", phone).single());
  await must(root.from("professionals").update({ deleted_at: new Date().toISOString() }).eq("id", row.id).select("id")); // not in the searches of other tests
  expect(row.category_ids).toEqual(["painter", "electrician"]);
});

test("Ψ10 a second trade counts wherever people are matched: others for the same job, empty categories, closing one", async () => {
  // Nikos the plumber says no; Eleni the electrician also does plumbing, in the same town
  const nikos = await pro("pro"), eleni = await pro("pro2");
  const place = await must(root.from("professionals").select("city, lat, lng").eq("id", eleni.id).single());
  const there = await must(root.from("professionals").select("city, lat, lng").eq("id", nikos.id).single());
  await must(root.from("professionals").update(there).eq("id", eleni.id).select("id"));
  const admin = await dbAs("admin");
  const plumbers = async () => (await must(admin.rpc("staff_category_counts")) as { category_id: string; professionals: number }[])
    .find((x) => x.category_id === "plumber")!.professionals;
  const before = await plumbers(); // other tests register plumbers too
  try {
    const c = await dbAs("customer"), b = await makeBooking("customer", "pro", { status: "declined" });
    const others = async () => (await must(c.rpc("similar_professionals", { p_booking_id: b.id })) as { id: string }[]).map((o) => o.id);
    expect(await others()).not.toContain(eleni.id);
    expect((await (await dbAs("pro2")).rpc("set_my_trades", { p_extra: ["plumber"] })).error).toBeNull();
    expect(await others()).toContain(eleni.id);
    // Sent to her as a plumber, not as an electrician
    const sent = await must(c.rpc("send_to_another", { p_booking_id: b.id, p_professional_id: eleni.id })) as unknown as string;
    expect((await must(root.from("bookings").select("category_id").eq("id", sent).single())).category_id).toBe("plumber");

    expect(await plumbers()).toBe(before + 1);
    expect((await admin.rpc("coverage_gaps")).error).toBeNull();
  } finally {
    await must(root.from("professionals").update(place).eq("id", eleni.id).select("id"));
  }
});

// ── What it costs (migration 163) ─────────────────────────────

/** The subscription of Anna, cleaner; `change` prepares it */
const annasPrice = async (change?: object) => {
  const { id } = await pro("pro3");
  if (change) await must(root.from("subscriptions").update(change).eq("professional_id", id).select("id"));
  return await must(root.from("subscriptions").select("payment_status, total_amount, monthly_price").eq("professional_id", id).single());
};
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
/** The free months, nothing paid yet, 12 months chosen */
const freeMonths = () => annasPrice({ payment_status: "pending", billing_plan: "annual", starts_at: inDays(-10), ends_at: inDays(170), created_at: inDays(-10) });

test.describe("the price", () => {
  test.skip(!hasMigration("163"), "the sum comes with migration 163");
  test.beforeEach(freeMonths);
  test.afterAll(freeMonths);

  test("Ψ11 a cleaner who adds plumber sees 117 euros before saving, and owes 117; one price group is paid once", async ({ as }) => {
    const anna = await as("pro3");
    await anna.goto("/dashboard?tab=profile");
    const box = anna.locator("#trades"), add = box.getByLabel("Κάνεις και κάτι άλλο;"), line = box.getByText("Η συνδρομή σου γίνεται");
    await add.selectOption({ label: "Υδραυλικός" });
    await expect(line).toContainText(/117\s€ για 12 μήνες, αντί για 33\s€\. Στους δωρεάν μήνες δεν πληρώνεις τίποτα\./);
    // The same price group as the plumber: the same sum. Without both: no line
    await add.selectOption({ label: "Ηλεκτρολόγος" });
    await expect(line).toContainText(/117\s€/);
    await box.getByRole("button", { name: "Αφαίρεση: Ηλεκτρολόγος" }).click();
    await box.getByRole("button", { name: "Αφαίρεση: Υδραυλικός" }).click();
    await expect(line).toHaveCount(0);
    expect(await trades((await pro("pro3")).id)).toEqual(["house-cleaning"]); // only asked, nothing saved

    await add.selectOption({ label: "Υδραυλικός" });
    await box.getByRole("button", { name: "Αποθήκευση επαγγελμάτων" }).click();
    await expect(box.getByText("Αποθηκεύτηκε")).toBeVisible();
    expect(await annasPrice()).toMatchObject({ total_amount: 117, monthly_price: 9.75 });

    // The plans there have the sum too, and choosing another one is accepted
    await anna.goto("/dashboard?tab=subscription");
    await expect(anna.getByRole("main")).toContainText(/117\s€ με ΦΠΑ/);
    await anna.getByRole("radio", { name: /6 Μήνες/ }).check();
    await anna.getByRole("button", { name: "Επιλογή αυτού του πλάνου" }).click();
    await expect.poll(async () => (await annasPrice()).total_amount).toBe(70);
  });

  test("Ψ12 the sum is the same whichever trade is the main one, and one trade less costs less", async () => {
    const { id } = await pro("pro");
    await must(root.from("subscriptions").update({ billing_plan: "annual" }).eq("professional_id", id).eq("payment_status", "pending").select("id")); // other tests choose other plans
    await must((await dbAs("pro")).rpc("set_my_trades", { p_extra: ["house-cleaning"] }).then((r) => ({ data: true, error: r.error })));
    const plumber = async () => Number((await must(root.from("subscriptions").select("total_amount").eq("professional_id", id).eq("payment_status", "pending").single())).total_amount);
    expect(await plumber()).toBe(117);
    await must((await dbAs("pro")).rpc("set_my_trades", { p_extra: [] }).then((r) => ({ data: true, error: r.error })));
    expect(await plumber()).toBe(84);
  });

  test("Ψ13 what is paid stays paid: a new price group counts from the renewal", async ({ as }) => {
    await annasPrice({ payment_status: "verified", total_amount: 33, ends_at: inDays(100) });
    const anna = await as("pro3"), db = await dbAs("pro3");
    await anna.goto("/dashboard?tab=profile");
    const box = anna.locator("#trades");
    await box.getByLabel("Κάνεις και κάτι άλλο;").selectOption({ label: "Υδραυλικός" });
    await expect(box.getByText("Η συνδρομή σου γίνεται")).toContainText("Τώρα δεν πληρώνεις τίποτα. Ισχύει από την ανανέωση, στις");
    await box.getByRole("button", { name: "Αποθήκευση επαγγελμάτων" }).click();
    await expect(box.getByText("Αποθηκεύτηκε")).toBeVisible();
    expect(await annasPrice()).toMatchObject({ payment_status: "verified", total_amount: 33 });

    // Close to the end: the renewal is the sum, and the old amount is refused
    await annasPrice({ ends_at: inDays(5) });
    expect((await db.rpc("choose_subscription_plan", { p_billing_plan: "annual", p_expected_total: 33 })).error?.message).toBe("price_changed");
    const made = await must(db.rpc("choose_subscription_plan", { p_billing_plan: "annual", p_expected_total: 117 })) as unknown as string;
    expect(Number((await must(root.from("subscriptions").select("total_amount").eq("id", made).single())).total_amount)).toBe(117);
    await must(root.from("subscriptions").delete().eq("id", made).select("id"));
  });

  test("Ψ14 a price that changes reaches those who have it as a second one, and never raises what somebody chose", async () => {
    await must((await dbAs("pro3")).rpc("set_my_trades", { p_extra: ["plumber"] }).then((r) => ({ data: true, error: r.error })));
    const admin = await dbAs("admin");
    const now = { monthly: 30, semi: 50, annual: 84 };
    const set = (to: typeof now, seen: typeof now) => must(admin.rpc("staff_set_prices", { p_tier: "trades", p_totals: to, p_seen: seen }).then((r) => ({ data: true, error: r.error })));
    try {
      await set({ ...now, annual: 70 }, now);
      expect((await annasPrice()).total_amount).toBe(103);
      await set({ ...now, annual: 96 }, { ...now, annual: 70 });
      expect((await annasPrice()).total_amount).toBe(117);
    } finally {
      await must(root.from("subscription_prices").update({ total: 84 }).eq("tier", "trades").eq("billing_plan", "annual").select("tier"));
    }
  });

  test("Ψ15 nobody asks for somebody else's price", async () => {
    expect((await visitor().rpc("my_price_with", { p_extra: ["plumber"] })).error).not.toBeNull();
    expect(await must((await dbAs("customer")).rpc("my_price_with", { p_extra: ["plumber"] }))).toEqual([]);
    expect(await must((await dbAs("pro3")).rpc("my_price_with", { p_extra: ["plumber", "no-such-trade"] }))).toMatchObject([{ now_total: 33, new_total: 117, months: 12, paid_until: null }]);
  });
});

test("Ψ16 the trades that go with the main one are offered, never ticked, and one press adds them", async ({ page }) => {
  await page.goto("/register/professional");
  await page.getByRole("button", { name: "Πλακάκια / Μάρμαρα" }).click();
  const add = page.getByRole("button", { name: /^Προσθήκη: / }), chosen = page.getByRole("button", { name: /^Αφαίρεση: / });
  await expect(add).toHaveText(["Ξύλινα Δάπεδα / Laminate", "Σοβατίσματα", "Γυψοσανίδες"]);
  await expect(chosen, "nothing is ticked for them").toHaveCount(0);
  const price = page.getByText("Η συνδρομή σου γίνεται");
  await add.first().click();
  await expect(chosen).toHaveText(["Ξύλινα Δάπεδα / Laminate"]);
  await expect(add, "not offered twice").toHaveText(["Σοβατίσματα", "Γυψοσανίδες"]);
  await expect(price, "one price group").toHaveCount(0);
  await chosen.first().click();
  await expect(add).toHaveCount(3);
  // A trade of another price group: the new total appears, as with the list
  await page.goto("/register/professional?category=small-moving");
  await page.getByRole("button", { name: "Προσθήκη: Μετακομίσεις" }).click();
  await expect(price).toContainText(/117\s€ για 12 μήνες, αντί για 33\s€/);
});

test("Ψ17 boiler service is a trade of its own, with its licence, its month and its words", async ({ page, as }) => {
  test.skip(!hasMigration("175"), "boiler service comes with migration 175");
  await more(["boiler-service"]);
  const { slug } = await pro("pro3");
  const anna = await as("pro3");
  await anna.goto("/dashboard?tab=profile");
  await expect(anna.locator("#licence-number-boiler-service")).toBeVisible();
  for (const typed of ["συντήρηση καυστήρα", "sintirisi levita"]) {
    await page.goto(`/services?q=${encodeURIComponent(typed)}`);
    await expect(page.locator(`a[href*="/professional/${slug}?trade=boiler-service"]`), typed).toHaveCount(1);
  }
  expect((await root.rpc("service_month", { p_category_id: "boiler-service" })).data).toBe(9);
  // One switch for the boiler, not two that read the same: the one that is on
  const customer = await customerId("customer"), wipe = () => must(root.from("service_reminders").delete().eq("customer_id", customer).select("category_id"));
  await wipe();
  expect((await (await dbAs("customer")).rpc("set_service_reminder", { p_category_id: "boiler-service", p_on: true })).error).toBeNull();
  const maria = await as("customer");
  await maria.goto("/my-bookings");
  await expect(maria.getByRole("switch", { name: /Service λέβητα/ })).toHaveCount(1);
  await expect(maria.getByRole("switch", { name: /Service λέβητα/ })).toBeChecked();
  await wipe();
  // Its own picture, in every size
  for (const size of ["", "small/", "large/"]) expect((await page.request.get(`/img/objects/${size}boiler.webp`)).status()).toBe(200);
});
