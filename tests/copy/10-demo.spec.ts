// Made-up profiles and honest numbers: nobody may take a demo profile
// for a real person, and a profile never claims reviews that do not exist
import { test, expect, pro, root, must, cleanSlate, makeBooking, customerId } from "./lib";
import { isDemoProfessional, NOT_DEMO_FILTER } from "../../lib/demo";

const OLD  = "a1000000-0000-0000-0000-000000000001"; // one of the first eight
const NEW  = "d0000000-0000-0000-0000-00000000c0de"; // the group of 1,000
const NEAR = ["a1000000-0000-0000-0000-000000000009", "d0000001-0000-0000-0000-000000000000"]; // just outside both
const person = (id: string, last: string) => ({
  id, first_name: "Δοκιμή", last_name: last, phone: "0000000000", email: `${last}@example.invalid`,
  category_id: "plumber", tier: "trades", city: "Θεσσαλονίκη", status: "active", profile_complete: true,
});
const remove = async () => { await must(root.from("professionals").delete().in("id", [OLD, NEW, ...NEAR]).select("id")); };

/** The database writes the address of a profile itself */
const slugOf = async (id: string) => (await must(root.from("professionals").select("slug").eq("id", id).single())).slug as string;

test.beforeAll(async () => {
  await cleanSlate();
  await remove();
  await must(root.from("professionals").insert([person(OLD, "Alpha"), person(NEW, "Beta"), person(NEAR[0], "Gamma"), person(NEAR[1], "Delta")]).select("id"));
});
test.afterAll(remove);

test("Δ1 the filter and the check agree on who is made up", async () => {
  const all  = await must(root.from("professionals").select("id"));
  const real = await must(root.from("professionals").select("id").or(NOT_DEMO_FILTER));
  expect(real.map((p) => p.id).sort()).toEqual(all.map((p) => p.id).filter((id) => !isDemoProfessional(id)).sort());
  expect(real.map((p) => p.id)).toEqual(expect.arrayContaining(NEAR));
  expect(all.length - real.length).toBe(2);
});

for (const [lang, meaning] of [["", "Φανταστικό προφίλ"], ["/en", "Made-up profile"]])
  test(`Δ2 a made-up profile says Demo, a real one does not ${lang}`, async ({ page }) => {
    for (const id of [OLD, NEW]) {
      await page.goto(`${lang}/professional/${await slugOf(id)}`);
      await expect(page.locator("h1")).toContainText("Demo");
      await expect(page.locator("h1")).toContainText(meaning);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    }
    await page.goto(`${lang}/professional/${(await pro("pro")).slug}`);
    await expect(page.locator("h1")).not.toContainText("Demo");

    // On the cards of the search, also on a narrow phone
    await page.setViewportSize({ width: 340, height: 740 });
    await page.goto(`${lang}/services?category=plumber`);
    await expect(page.locator(`a[href$="/professional/${await slugOf(OLD)}"]`)).toContainText(meaning);
    await expect(page.locator(`a[href$="/professional/${(await pro("pro")).slug}"]`)).not.toContainText(meaning);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

test("Δ3 stars and number of reviews always equal the reviews that exist", async () => {
  const mine = (await pro("pro")).id;
  const agrees = async () => {
    const reviews = await must(root.from("reviews").select("professional_id, rating, weight").eq("status", "active").is("deleted_at", null));
    for (const p of await must(root.from("professionals").select("id, rating, review_count"))) {
      const own = reviews.filter((r) => r.professional_id === p.id);
      const weights = own.reduce((sum, r) => sum + Number(r.weight), 0);
      const average = weights ? own.reduce((sum, r) => sum + r.rating * Number(r.weight), 0) / weights : 0;
      expect(p.review_count, p.id).toBe(own.length);
      expect(Math.abs(Number(p.rating) - average), p.id).toBeLessThanOrEqual(0.056); // the column keeps one decimal
    }
  };
  const booking = await makeBooking("customer", "pro", { status: "completed" });
  const base = { professional_id: mine, status: "active", text: "Δοκιμή" };
  const [first] = await must(root.from("reviews").insert([
    { ...base, customer_id: await customerId("customer"),  rating: 5, type: "verified", weight: 2, booking_id: booking.id },
    { ...base, customer_id: await customerId("customer2"), rating: 2, type: "user", weight: 0.5 },
  ]).select("id"));
  await agrees();
  await must(root.from("reviews").update({ rating: 3 }).eq("id", first.id).select("id"));
  await agrees();
  await must(root.from("reviews").update({ status: "removed" }).eq("id", first.id).select("id"));
  await agrees();
  await cleanSlate();
  await agrees();
});
