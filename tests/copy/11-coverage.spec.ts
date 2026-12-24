// Κάλυψη: which services are missing in which big cities (migration 065)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, root, must, cleanSlate, dbAs, visitor, PEOPLE } from "./lib";
import { areasOfPlace } from "@/lib/areas";
import type { Coverage } from "@/components/admin/CoverageTab";

const ADDED = "Κάλυψης"; // last name of everyone made here

const ask = async (choice: Record<string, unknown> = {}) =>
  (await must((await dbAs("admin")).rpc("coverage_gaps", choice))) as Coverage;
/** How many the database counts for one service of one city; "enough" when it is not missing */
const have = async (city: string, category: string, choice: Record<string, unknown> = {}) =>
  (await ask({ p_city: city, p_limit: 60, p_goal: 10, ...choice })).gaps.find((g) => g.city === city && g.category === category)?.have ?? "enough";

async function addPro(p: { city: string; lat: number | null; lng: number | null; category?: string; areas?: string[]; [column: string]: unknown }) {
  const { areas = [], category = "pools", ...rest } = p;
  const row = await must(root.from("professionals").insert({
    first_name: "Δοκιμή", last_name: ADDED, phone: "2100000099", email: `cover-${crypto.randomUUID()}@trustia.test`,
    category_id: category, tier: "specialists", status: "active", profile_complete: true, ...rest,
  }).select("id").single());
  if (areas.length) await must(root.from("professional_areas").insert(areas.map((area_id) => ({ professional_id: row.id, area_id }))).select("area_id"));
  return row.id as string;
}

async function clean() {
  await must(root.from("professionals").delete().eq("last_name", ADDED).select("id"));
  await must(root.from("notification_requests").delete().like("email", "cover-%").select("id"));
}
test.beforeEach(async () => { await cleanSlate(); await clean(); });
test.afterAll(clean);

test("Γ1 only people with the right see the coverage", async () => {
  const refused = async (c: { rpc: (name: string) => PromiseLike<{ error: { code: string } | null }> }) =>
    expect((await c.rpc("coverage_gaps")).error?.code).toBe("42501");
  await refused(visitor());
  await refused(await dbAs("customer"));
  await refused(await dbAs("pro"));

  const admin = await dbAs("admin"), member = await dbAs("customer2");
  for (const [permission, allowed] of [["announcements.edit", false], ["coverage.view", true]] as const) {
    const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: `Κάλυψη ${Date.now()}`, p_description: "", p_grants: [{ permission, scopeType: "all", scopeId: "" }] })) as string;
    try {
      await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }));
      if (allowed) expect((await member.rpc("coverage_gaps")).error).toBeNull();
      else await refused(member);
    } finally {
      await admin.rpc("remove_staff_member", { p_user_id: member.uid, p_role_id: group });
      await admin.rpc("delete_staff_group", { p_id: group });
    }
  }
});

test("Γ2 each professional counts where the search would show them", async () => {
  const larissa = { city: "Λάρισα", lat: 39.639, lng: 22.419 };
  await addPro(larissa);
  await addPro({ ...larissa, vacation_start: "2020-01-01", vacation_end: "2099-01-01" }); // on holiday: still ours
  await addPro({ city: "ΛΑΡΙΣΑ, Ελλάδα", lat: null, lng: null });                          // no coordinates: by name
  await addPro({ city: "Χωριό", lat: 39.80, lng: 22.42 });                                 // 18 km away
  await addPro({ ...larissa, status: "inactive" });
  await addPro({ ...larissa, profile_complete: false });
  await addPro({ ...larissa, areas: ["volos-kentro"] });                                   // lives here, works in Volos
  expect(await have("larissa", "pools")).toBe(4);
  expect(await have("larissa", "pools", { p_km: 10 })).toBe(3);
  expect(await have("volos", "pools")).toBe(1);
  expect(await have("athens", "pools")).toBe(0);
});

test("Γ3 made-up profiles and requests count only when asked for", async () => {
  await addPro({ id: "d0000000-0000-4000-8000-00000000c0fe", city: "Δράμα", lat: 41.151, lng: 24.147 });
  expect(await have("drama", "pools")).toBe(0);
  expect(await have("drama", "pools", { p_demo: true })).toBe(1);

  await must(root.from("notification_requests").insert({ email: "cover-made-up@example.invalid", category_id: "pools", location: "Δράμα" }).select("id"));
  const asked = async (p_demo: boolean) => (await ask({ p_city: "drama", p_limit: 60, p_demo })).gaps.find((g) => g.category === "pools")?.asked;
  expect([await asked(false), await asked(true)]).toEqual([0, 1]);
});

test("Γ4 first need first, then the bigger city, and requests cannot buy the top", async () => {
  const requests = Array.from({ length: 30 }, (_, i) => ({ email: `cover-${i}@trustia.test`, category_id: "pools", location: "Τρίπολη, Ελλάδα" }));
  await must(root.from("notification_requests").insert([...requests,
    { email: "cover-0@trustia.test", category_id: "pools", location: "Tripoli" },            // the same person again
    { email: "cover-far@trustia.test", category_id: "pools", location: "Μικρό χωριό" }]).select("id"));

  const all = await ask();
  expect(all.gaps).toHaveLength(15);
  expect(all.gaps.every((g) => g.first_need)).toBe(true);
  expect(all.gaps[0].city).toBe("athens");
  expect(all.elsewhere).toBeGreaterThanOrEqual(1);

  const tripoli = (await ask({ p_city: "tripoli", p_limit: 60 })).gaps;
  const pools = tripoli.findIndex((g) => g.category === "pools");
  expect(tripoli[pools].asked).toBe(30);
  expect(tripoli.slice(0, pools).every((g) => g.first_need)).toBe(true);
  expect(tripoli[pools + 1].first_need).toBe(false); // first among the services that are not of first need
});

test("Γ5 numbers outside the limits come back inside them", async () => {
  const wild = await ask({ p_goal: 9999, p_km: 9999, p_limit: 9999 });
  expect([wild.goal, wild.km, wild.gaps.length]).toEqual([10, 60, 60]);
  const low = await ask({ p_goal: -1, p_km: -1, p_limit: -1 });
  expect([low.goal, low.km, low.gaps.length]).toEqual([1, 5, 1]);
  expect((await ask({ p_city: "'; drop table x" })).gaps).toEqual([]);
});

test("Γ6 the areas of each city are the same in the database and in the code", () => {
  const file = (name: string) => readFileSync(join(__dirname, "..", "..", "supabase", "migrations", name), "utf8");
  const sql = file("065_coverage_gaps.sql");
  // 122 wrote the areas of the big cities again, when they got their sides
  const later = new Map([...file("122_cities_with_all_their_areas.sql").matchAll(/area_ids = (ARRAY\[[^\]]*\]) WHERE id = '(\w+)'/g)].map((m) => [m[2], m[1]]));
  const rows = [...sql.matchAll(/^ {2}\('(\w+)', '([^']+)', '[^']+', \d+, ([\d.]+), ([\d.]+),\s+(ARRAY\[[^\]]*\]|'\{\}')/gm)];
  expect(rows).toHaveLength(31);
  for (const [, id, name, lat, lng, areas] of rows)
    expect([...(later.get(id) ?? areas).matchAll(/'([\w-]+)'/g)].map((m) => m[1]).sort(), id)
      .toEqual(areasOfPlace({ name, lat: Number(lat), lng: Number(lng) }).sort());
});

test("Γ7 the page: where to start, one city, and the example with made-up profiles", async ({ as }) => {
  const page = await as("admin");
  await page.goto("/admin?tab=coverage");
  await expect(page.getByRole("heading", { name: "Ξεκίνα από εδώ" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Αθήνα" }).first()).toBeVisible();
  await page.getByRole("cell", { name: "Καβάλα" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Τι λείπει: Καβάλα" })).toBeVisible();
  await page.getByRole("link", { name: "Και τα φανταστικά προφίλ" }).click();
  await expect(page.getByText("Αυτή η εικόνα είναι παράδειγμα")).toBeVisible();
  await expect(page).toHaveURL(/city=kavala/);
});
