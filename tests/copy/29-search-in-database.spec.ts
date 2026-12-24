// =============================================================
// tests/copy/29-search-in-database.spec.ts
// =============================================================
// search_professionals() (migration 170) writes in SQL rules that the
// pages also have in TypeScript. If one of the two changes alone, this
// says so. How it looks on the page: 14-areas, 15-villages,
// 25-new-members, 27-list-order and 30-several-trades.
// =============================================================

import { withNewMembers } from "../../lib/new-members";
import { expect, must, root, test, visitor } from "./lib";

const NAME = "Βασιλικός", old = "2020-01-01T00:00:00Z";
const person = (first_name: string, rest: object = {}) => ({
  first_name, last_name: NAME, phone: "2100000029", email: `search-${crypto.randomUUID()}@trustia.test`,
  category_id: "pools", tier: "specialists", status: "active", profile_complete: true, booking_mode: "contact",
  city: "Καβάλα", lat: 40.94, lng: 24.41, rating: 0, review_count: 0, list_score: 0, created_at: old, ...rest,
});
interface Row { id: string; first_name: string; created_at: string; review_count: number; distance_km: number }
const search = async (question: object) =>
  await must(visitor().rpc("search_professionals", { p_category: "pools", p_lat: 40.94, p_lng: 24.41, p_per_page: 50, ...question })) as { total: number; people: Row[] };
const ours = async (question: object) => {
  const ids = new Set((await must(root.from("professionals").select("id").eq("last_name", NAME))).map((p: { id: string }) => p.id));
  return (await search(question)).people.filter((p) => ids.has(p.id));
};
const remove = () => root.from("professionals").delete().eq("last_name", NAME);
test.beforeEach(async () => { await remove(); });
test.afterAll(async () => { await remove(); });

test("Χ100 the places of new members are the same in the database and in lib/new-members.ts", async () => {
  // Three crowds, kept apart by the way of booking: many known, few known, only new
  const crowd = (booking_mode: string, known: number, fresh: number) => [
    ...Array.from({ length: known }, (_, i) => person(`Γνωστός${i}`, { booking_mode, review_count: 50 - i, rating: 4, list_score: 4 - i / 100 })),
    ...Array.from({ length: fresh }, (_, i) => person(`Νέος${i}`, { booking_mode, lat: 40.94 + ((i * 7) % 5) / 50, created_at: new Date(Date.now() - i * 86_400_000).toISOString() })),
  ];
  await must(root.from("professionals").insert([...crowd("contact", 21, 4), ...crowd("date", 6, 5), ...crowd("full", 0, 3)]).select("id"));

  for (const mode of ["contact", "date", "full"]) {
    const { people } = await search({ p_mode: mode });
    // Put the list in the order without places for anybody, then let the site give them
    const known = people.filter((p) => p.review_count > 0), others = people.filter((p) => p.review_count === 0);
    const expected = withNewMembers([...known, ...others].map((p) => ({ ...p, distanceKm: p.distance_km })), 5);
    expect(people.map((p) => p.first_name), mode).toEqual(expected.map((p) => p.first_name));
  }
  expect((await ours({ p_mode: "contact" })).length).toBe(25);

  // Pages cut the same list: nobody twice, nobody lost
  const whole = (await search({})).people.map((p) => p.id), cut: string[] = [];
  for (let page = 1; cut.length < whole.length && page < 20; page++) cut.push(...(await search({ p_per_page: 7, p_page: page })).people.map((p) => p.id));
  expect(cut).toEqual(whole);
});

test("Χ101 a visitor who asks the database directly gets no contact details and nobody who is hidden", async () => {
  await must(root.from("professionals").insert([
    person("Φανερός"), person("Ανενεργός", { status: "inactive" }), person("Μισός", { profile_complete: false }),
    person("Σβησμένος", { deleted_at: old }), person("Διακοπές", { vacation_start: "2020-01-01", vacation_end: "2090-01-01" }), person("Έληξε"),
  ]).select("id"));
  const { id } = await must(root.from("professionals").select("id").eq("last_name", NAME).eq("first_name", "Έληξε").single()) as { id: string };
  await must(root.from("subscriptions").insert({ professional_id: id, tier: "specialists", plan_type: "annual", billing_plan: "annual",
    start_date: "2020-01-01", end_date: "2021-01-01", starts_at: old, ends_at: "2021-01-01T00:00:00Z", payment_status: "pending" }).select("id"));

  const seen = await ours({ p_km: 60 });
  expect(seen.map((p) => p.first_name)).toEqual(["Φανερός"]);
  expect(JSON.stringify(seen)).not.toMatch(/2100000029|@trustia\.test/);
  expect(Object.keys(seen[0]).filter((key) => /phone|email|user_id/.test(key))).toEqual([]);

  // "%" and "_" are letters, so they do not list everybody; a quote is only a quote
  for (const p_name of ["%", "_", "\\", "' OR 1=1 --"]) expect((await ours({ p_name, p_category: null })), p_name).toEqual([]);
});

test("Χ102 whoever asks the database directly gets from 1 to 50 people at a time, never an error", async () => {
  await must(root.from("professionals").insert(Array.from({ length: 55 }, (_, i) => person(`Πλήθος${i}`))).select("id"));
  for (const [asked, given] of [[0, 1], [-5, 1], [null, 1], [7, 7], [50, 50], [51, 50], [2147483647, 50]] as const) {
    const { total, people } = await search({ p_per_page: asked });
    expect(people.length, `asked for ${asked}`).toBe(given);
    expect(total).toBeGreaterThanOrEqual(55);
  }
});
