// The four one-tap questions of a review (migration 085): optional, only
// after a real job, counted once, totals from 3 answers, private one by one.
import { test, expect, root, must, cleanSlate, dbAs, visitor, makeBooking, customerId, pro, day, sawPhone, type Person } from "./lib";

test.beforeEach(cleanSlate);

const facts = async (id: string) => (await must(root.from("review_facts").select("*").eq("professional_id", id).single())) as Record<string, number | null>;

/** A verified review, written the way the site writes it */
async function review(who: Person, whom: Person, answers: Record<string, unknown> = {}) {
  const b = await makeBooking(who, whom, { status: "completed", booking_date: day(-2) });
  const db = await dbAs(who);
  const { error } = await db.from("reviews").insert({
    professional_id: (await pro(whom)).id, customer_id: await customerId(who), booking_id: b.id, rating: 5, type: "verified", ...answers,
  });
  expect(error).toBeNull();
}
/** More customers than the copy has people: written straight into the database */
async function many(whom: Person, rows: Record<string, unknown>[]) {
  for (const [i, answers] of rows.entries()) {
    const c = await must(root.from("customers").insert({ display_name: `Απαντήσεις ${i}` }).select("id").single()) as { id: string };
    await must(root.from("reviews").insert({ professional_id: (await pro(whom)).id, customer_id: c.id, rating: 5, type: "verified", weight: 2, status: "active", ...answers }).select("id"));
  }
}

test("Π45 a review with two taps, changed later; the rest stays unanswered", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-2) });
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await page.getByRole("button", { name: "Γράψε κριτική" }).click();
  await page.getByRole("radio", { name: "5 αστέρια" }).click();
  const ask = (name: string) => page.getByRole("group", { name });
  await ask("Κράτησε την τιμή;").getByRole("button", { name: "Ναι" }).click();
  await ask("Ήταν στην ώρα που είπατε;").getByRole("button", { name: "Όχι" }).click();
  await ask("Θα καλούσες ξανά;").getByRole("button", { name: "Ναι" }).click();
  await ask("Θα καλούσες ξανά;").getByRole("button", { name: "Ναι" }).click(); // taken back
  await page.getByRole("button", { name: /Δημοσίευση/ }).click();
  const saved = () => must(root.from("reviews").select("type, on_time, kept_price, left_clean, call_again").single());
  await expect.poll(async () => (await root.from("reviews").select("id")).data?.length).toBe(1);
  expect(await saved()).toEqual({ type: "verified", on_time: false, kept_price: true, left_clean: null, call_again: null });

  // Editing starts from the earlier answers
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: /Επεξεργασία|Άλλαξε/ }).first().click();
  await expect(ask("Ήταν στην ώρα που είπατε;").getByRole("button", { name: "Όχι" })).toHaveAttribute("aria-pressed", "true");
  await ask("Ήταν στην ώρα που είπατε;").getByRole("button", { name: "Ναι" }).click();
  await page.getByRole("button", { name: /Αποθήκευσε την κριτική/ }).click();
  await expect.poll(async () => ((await saved()) as { on_time: boolean }).on_time).toBe(true);
  expect(await saved()).toMatchObject({ kept_price: true, left_clean: null });
});

test("Π46 the profile shows every total from 3 answers up, the list only the strongest", async ({ page }) => {
  const yes = { kept_price: true, on_time: true }, late = { kept_price: true, on_time: false };
  await many("pro2", [yes, { ...late, left_clean: true }]);
  const p = await pro("pro2");
  await page.goto(`/professional/${p.slug}`);
  await expect(page.getByText("Κράτησε την τιμή")).toHaveCount(0); // two are too few
  expect(await facts(p.id)).toMatchObject({ kept_price_yes: null, kept_price_all: null });
  await many("pro2", [late, {}]);
  expect(await facts(p.id)).toMatchObject({ kept_price_yes: 3, kept_price_all: 3, on_time_yes: 1, on_time_all: 3, left_clean_all: null });
  await page.goto(`/professional/${p.slug}`);
  await expect(page.getByText("3 από 3")).toBeVisible();
  await expect(page.getByText("1 από 3")).toBeVisible();
  await page.goto(`/services?category=${p.category_id}`);
  await expect(page.getByText(/Κράτησε την τιμή: 3 από 3/).first()).toBeVisible();
  await expect(page.getByText(/Στην ώρα/)).toHaveCount(0);
});

test("Χ55 without a job there are no questions, and answers sent anyway are dropped", async ({ as }) => {
  const page = await as("customer2");
  await sawPhone("customer2", "pro2");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: /κριτική/i }).first().click();
  await expect(page.getByRole("radio", { name: "5 αστέρια" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Ήταν στην ώρα που είπατε;" })).toHaveCount(0);
  const db = await dbAs("customer2");
  expect((await db.from("reviews").insert({ professional_id: (await pro("pro2")).id, customer_id: await customerId("customer2"), rating: 1, type: "verified", on_time: false, call_again: false })).error).toBeNull();
  const row = await must(root.from("reviews").select("id, type, on_time, call_again").single()) as { id: string };
  expect(row).toMatchObject({ type: "phone", on_time: null, call_again: null });
  await db.from("reviews").update({ on_time: false }).eq("id", row.id);
  expect(await must(root.from("reviews").select("on_time").single())).toEqual({ on_time: null });
});

test("Χ56 nobody reads a single answer, writes the totals or counts twice", async () => {
  await review("customer", "pro2", { on_time: false, call_again: false });
  const { id } = await must(root.from("reviews").select("id").single()) as { id: string };
  const p = await pro("pro2");
  for (const db of [visitor(), await dbAs("pro2"), await dbAs("customer2"), await dbAs("customer"), await dbAs("admin")]) {
    expect((await db.from("reviews").select("on_time")).error).not.toBeNull();
    // Not by guessing either: a filter on the column would tell as much
    expect((await db.from("reviews").select("id").eq("on_time", false)).error).not.toBeNull();
    expect((await db.from("review_facts").upsert({ professional_id: p.id, on_time_yes: 99, on_time_all: 99 })).error).not.toBeNull();
    expect((await db.from("review_facts").delete().eq("professional_id", p.id)).error).not.toBeNull();
  }
  expect((await (await dbAs("pro2")).rpc("my_review_answers", { p_review_id: id })).data).toEqual([]);
  expect((await visitor().rpc("my_review_answers", { p_review_id: id })).error).not.toBeNull();
  expect((await (await dbAs("customer")).rpc("my_review_answers", { p_review_id: id })).data).toEqual([{ on_time: false, kept_price: null, left_clean: null, call_again: false }]);
  // A second review of the same professional
  expect((await (await dbAs("customer")).from("reviews").insert({ professional_id: p.id, customer_id: await customerId("customer"), rating: 5, type: "user" })).error).not.toBeNull();
  // Nobody changes somebody else's answer
  await (await dbAs("pro2")).from("reviews").update({ on_time: true }).eq("id", id);
  expect(await must(root.from("reviews").select("on_time").single())).toEqual({ on_time: false });
});

test("Χ57 a deleted or removed review stops counting, and many at once all count", async () => {
  await many("pro2", [{ on_time: true }, { on_time: true }, { on_time: false }, { on_time: true }]);
  const p = await pro("pro2");
  expect(await facts(p.id)).toMatchObject({ on_time_yes: 3, on_time_all: 4 });
  const rows = await must(root.from("reviews").select("id").eq("on_time", true)) as { id: string }[];
  await must(root.from("reviews").update({ status: "removed" }).eq("id", rows[0].id).select("id"));
  expect(await facts(p.id)).toMatchObject({ on_time_yes: 2, on_time_all: 3 });
  await must(root.from("reviews").delete().eq("id", rows[1].id).select("id"));
  expect(await facts(p.id)).toMatchObject({ on_time_yes: null, on_time_all: null });
  await Promise.all(Array.from({ length: 12 }, () => many("pro2", [{ on_time: true }])));
  expect(await facts(p.id)).toMatchObject({ on_time_yes: 13, on_time_all: 14 });
});
