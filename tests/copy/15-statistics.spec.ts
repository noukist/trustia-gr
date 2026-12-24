// Statistics of the admin: totals that are right, and nobody's name in them
import { test, expect, cleanSlate, customerId, dbAs, day, must, PEOPLE, pro, root, visitor } from "./lib";

test.beforeEach(cleanSlate);

type Steps = Record<"searches" | "empty" | "views" | "phones" | "requests" | "accepted" | "declined" | "expired" | "waiting" | "taken_back" | "completed", number> & { median_minutes: number | null };
const read = async (demo = false, days = 30) =>
  (await must((await dbAs("admin")).rpc("owner_statistics", { p_days: days, p_demo: demo }))) as {
    now: Steps; before: Steps; missing: { category_id: string; city: string; empty: number }[]; members: Record<string, number> };

test("Τ20 a search is counted once, by service and city, without what was typed", async ({ page }) => {
  const old = await read();
  const counted = () => page.waitForResponse((r) => r.url().includes("/rpc/count_search"));
  // A place next to Thessaloniki counts for Thessaloniki. Nobody made keys there: found nothing
  let sent = counted();
  await page.goto("/services?category=locksmith&location=%CE%A4%CE%BF%CF%8D%CE%BC%CF%80%CE%B1&lat=40.61&lng=22.98");
  expect((await sent).status()).toBe(204);
  const now = await read();
  expect(now.now.searches - old.now.searches).toBe(1);
  expect(now.now.empty - old.now.empty).toBe(1);
  expect(now.missing).toContainEqual(expect.objectContaining({ category_id: "locksmith", city: "Θεσσαλονίκη" }));
  sent = counted();
  await page.goto("/services?category=plumber");
  await sent;
  const later = await read();
  expect(later.now.searches - now.now.searches).toBe(1);
  expect(later.now.empty).toBe(now.now.empty); // there is a plumber
  // Typed text is not kept, an unknown service is not counted
  await must(visitor().rpc("count_search", { p_category: "δεν-υπάρχει", p_place: "", p_lat: null, p_lng: null, p_found: 0, p_found_real: 0 }));
  await must(visitor().rpc("count_search", { p_category: "locksmith", p_place: "Οδός Μυστική 5", p_lat: null, p_lng: null, p_found: 0, p_found_real: 0 }));
  const last = await read();
  expect(last.now.searches - later.now.searches).toBe(1);
  expect(JSON.stringify(last)).not.toContain("Μυστική");
});

test("Τ21 requests, answers and their time, with the period before beside them", async () => {
  const old = await read();
  expect(old.now.requests).toBe(0);
  const customer = await customerId("customer"), whom = await pro("pro2");
  const hours = (n: number) => new Date(Date.now() - n * 36e5).toISOString();
  const ask = async (made: string, status: string, extra = {}) => {
    const b = await must(root.from("bookings").insert({ customer_id: customer, professional_id: whom.id, customer_name: "Μαρία", booking_date: day(3),
      booking_mode: "date", status: "pending", created_at: made }).select("id").single());
    if (status !== "pending") await must(root.from("bookings").update({ status, ...extra }).eq("id", b.id).select("id"));
  };
  await ask(hours(2), "confirmed");
  await ask(hours(4), "declined");
  await ask(hours(6), "completed"); // straight from the test: no answer in between, so no answer time
  await ask(hours(5), "expired");
  await ask(hours(1), "cancelled", { cancelled_by: "customer" });
  await ask(hours(1), "pending");
  await ask(hours(24 * 40), "expired");
  const { now, before } = await read();
  expect(now).toMatchObject({ requests: 6, accepted: 2, declined: 1, expired: 1, waiting: 1, taken_back: 1, completed: 1 });
  expect(Math.abs(now.median_minutes! - 180)).toBeLessThanOrEqual(1);
  expect(before).toMatchObject({ requests: 1, expired: 1 });
  expect((await read(false, 7)).before.requests).toBe(0);
});

test("Τ22 views and phones count for the day, and made-up profiles only when asked", async () => {
  const real = await pro("pro2");
  const old = await read(), oldAll = await read(true);
  await must(visitor().rpc("increment_profile_view", { prof_id: real.id }));
  await must((await dbAs("customer")).rpc("reveal_phone", { p_professional_id: real.id })); // only a number that was opened counts
  await must((await dbAs("customer")).rpc("increment_phone_reveal", { prof_id: real.id }));
  const now = await read(), nowAll = await read(true);
  expect([now.now.views - old.now.views, now.now.phones - old.now.phones]).toEqual([1, 1]);
  expect(nowAll.now.views - oldAll.now.views).toBe(1);
  // A made-up professional of its own, removed at the end
  const id = "d0000000-0000-4000-8000-0000000abcde";
  await root.from("professionals").delete().eq("id", id);
  const user = (await dbAs("customer2")).uid;
  try {
    await must(root.from("professionals").insert({ id, user_id: user, first_name: "Φανταστικός", last_name: "Τάδε", phone: "2100000000", email: "x@example.invalid",
      category_id: "plumber", tier: "trades", status: "active" }).select("id"));
    await must(visitor().rpc("increment_profile_view", { prof_id: id }));
    expect((await read()).now.views).toBe(now.now.views);
    expect((await read(true)).now.views).toBe(nowAll.now.views + 1);
    expect((await read(true)).members.professionals).toBe((await read()).members.professionals + 1);
  } finally {
    await root.from("professionals").delete().eq("id", id);
  }
});

test("Χ50 only staff with the right sees the statistics", async () => {
  expect((await visitor().rpc("owner_statistics")).error).not.toBeNull();
  for (const who of ["customer", "pro"] as const)
    expect((await (await dbAs(who)).rpc("owner_statistics")).error?.message, who).toBe("not_allowed");

  // Staff: the group decides. With the right only the numbers open, no customers and no bookings
  const admin = await dbAs("admin"), member = await dbAs("customer2");
  for (const [permission, allowed] of [["pros.view", false], ["stats.view", true]] as const) {
    const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: `Αριθμοί ${permission} ${Date.now()}`, p_description: "",
      p_grants: [{ permission, scopeType: "all", scopeId: "" }] })) as string;
    try {
      await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }));
      const { data, error } = await member.rpc("owner_statistics");
      expect(error?.message ?? "", permission).toBe(allowed ? "" : "not_allowed");
      if (allowed) {
        expect(data).toHaveProperty("now.requests");
        expect((await member.from("customers").select("id").neq("user_id", member.uid)).data ?? []).toEqual([]);
      }
    } finally {
      await admin.rpc("remove_staff_member", { p_user_id: member.uid, p_role_id: group });
      await admin.rpc("delete_staff_group", { p_id: group });
    }
  }
});

test("Α30 the page says plainly when the numbers are few, and fits a phone", async ({ as }) => {
  const page = await as("admin");
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/admin?tab=stats&days=7");
  await expect(page.getByRole("heading", { name: "Στατιστικά" })).toBeVisible();
  await expect(page.getByText(/ακόμα λίγοι για συμπεράσματα|Δεν υπάρχουν ακόμα αριθμοί/)).toBeVisible();
  await page.getByRole("link", { name: "Και τα φανταστικά προφίλ" }).click();
  await expect(page).toHaveURL(/days=7&demo=1/);
  await expect(page.getByText(/η εικόνα είναι παράδειγμα/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
