// =============================================================
// 28-second-review.spec.ts
// =============================================================
// The same customer comes back to the same professional: one review for each
// person (migration 181). Corrected for a month, then changed once every six.
// Reviews of before that rule: 38-phone-first.spec.ts.
// =============================================================

import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { cleanSlate, forgetDeletedReviews, customerId, day, dbAs, expect, makeBooking, must, pro, root, sawPhone, test } from "./lib";
import type { Person } from "./lib";

const PHONE = { width: 375, height: 740 };
const NEW_WINDOW = "Γράψε κριτική";
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  mkdirSync(process.env.SHOTS, { recursive: true });
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const stars = async (whom: Person) =>
  must(root.from("professionals").select("rating, review_count").eq("id", (await pro(whom)).id).single());
/** Everything they wrote, the latest first */
const written = async (who: Person) =>
  must(root.from("reviews").select("id, rating, type, counts, again").eq("customer_id", await customerId(who)).order("created_at", { ascending: false })) as
    Promise<{ id: string; rating: number; type: string; counts: boolean; again: boolean }[]>;
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
/** What they wrote and looked at so far becomes older */
const pass = async (who: Person, days: number) => {
  await must(root.from("reviews").update({ created_at: ago(days) }).eq("customer_id", await customerId(who)).select("id"));
  await must(root.from("person_events").update({ created_at: ago(days + 1) }).eq("user_id", (await dbAs(who)).uid).eq("type", "phone_revealed").select("id"));
};
const write = async (who: Person, whom: Person, rating: number, extra: Record<string, unknown> = {}) =>
  (await (await dbAs(who)).from("reviews").insert({ professional_id: (await pro(whom)).id, customer_id: await customerId(who), rating, ...extra })).error?.message ?? "ok";

test.beforeEach(async () => {
  await cleanSlate();
  forgetDeletedReviews();
  for (const who of ["customer", "customer2"] as const)
    await must(root.from("person_events").delete().eq("user_id", (await dbAs(who)).uid).in("type", ["phone_revealed", "review_asked"]).select("id"));
});

test("Κ78 Maria books the same plumber again: her review is there to change, not a second one", async ({ as }) => {
  const p = await pro("pro");
  const first = await makeBooking("customer", "pro", { status: "completed", booking_date: day(-40) });
  expect(await write("customer", "pro", 5, { booking_id: first.id, on_time: true })).toBe("ok");
  await pass("customer", 35);
  const again = await makeBooking("customer", "pro", { status: "completed", booking_date: day(-1) });
  expect(await write("customer", "pro", 1, { booking_id: again.id })).toBe("review_too_soon");

  const maria = await as("customer");
  await maria.setViewportSize(PHONE);
  await maria.goto("/my-bookings");
  await expect(maria.getByText("Δες το ραντεβού").first()).toBeVisible();
  await expect(maria.getByRole("button", { name: "Γράψε κριτική" })).toHaveCount(0);
  await maria.goto(`/bookings/${again.id}`);
  await expect(maria.getByRole("button", { name: "Γράψε κριτική" })).toHaveCount(0);

  // The month for corrections has passed: the page says from when
  await maria.goto(`/professional/${p.slug}`);
  await expect(maria.getByText(/Μπορείς να αλλάξεις την κριτική σου από \d+ \S+ 20\d\d\./)).toBeVisible();
  await expect(maria.getByRole("button", { name: /Επεξεργασία κριτικής|Γράψε κριτική|Γράψε νέα κριτική/ })).toHaveCount(0);

  // Six months later she changes it, once: the new words take the place of the old
  await pass("customer", 190);
  await maria.reload();
  await expect(maria.getByText("Την αλλάζεις μία φορά, και μετά ξανά σε 6 μήνες.")).toBeVisible();
  await maria.getByRole("button", { name: "Επεξεργασία κριτικής" }).scrollIntoViewIfNeeded();
  await shot(maria, "8-change-once");
  await maria.getByRole("button", { name: "Επεξεργασία κριτικής" }).click();
  const dialog = maria.getByRole("dialog", { name: "Επεξεργασία κριτικής" });
  await dialog.getByRole("radio", { name: "3 αστέρια" }).click();
  await dialog.getByRole("button", { name: /Αποθήκευσε την κριτική/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(maria.getByText(/Μπορείς να αλλάξεις την κριτική σου από/)).toBeVisible();
  expect(await written("customer")).toMatchObject([{ rating: 3, counts: true }]);
  expect(await stars("pro")).toEqual({ rating: 3, review_count: 1 });
  const db = await dbAs("customer"), id = (await written("customer"))[0].id;
  expect((await db.from("reviews").update({ rating: 1 }).eq("id", id)).error?.message).toBe("review_locked");

  // Deleting is no way around: a new one waits the same six months
  await maria.getByRole("button", { name: "Διαγραφή κριτικής" }).click();
  await expect(maria.getByText("Νέα θα μπορείς να γράψεις μετά από 6 μήνες.", { exact: false })).toBeVisible();
  await maria.getByRole("button", { name: "Ναι, σβήσε την" }).click();
  await expect(maria.getByText(/Νέα μπορείς να γράψεις από \d+/)).toBeVisible();
  expect(await written("customer")).toEqual([]);
  expect(await write("customer", "pro", 1)).toBe("wait_after_delete");
});

test("Κ79 after a phone number: opening it again does not open the way to a second review", async ({ as }) => {
  const p = await pro("pro2");
  await sawPhone("customer2", "pro2");
  expect(await write("customer2", "pro2", 2)).toBe("ok");
  await pass("customer2", 31);
  await sawPhone("customer2", "pro2");
  expect(await write("customer2", "pro2", 1)).toBe("review_too_soon");
  const petros = await as("customer2");
  await petros.goto(`/professional/${p.slug}`);
  await expect(petros.getByText(/Μπορείς να αλλάξεις την κριτική σου από/)).toBeVisible();
  await expect(petros.locator("[id^=review-]")).toHaveCount(1);
});

test("Χ97 around the rule: two at once, invented columns, one that staff took down", async () => {
  await sawPhone("customer2", "pro2");
  const answers = await Promise.all([1, 2, 3].map((n) => write("customer2", "pro2", n, { counts: false, again: true, favourite: true })));
  expect(answers.filter((a) => a === "ok").length).toBeLessThanOrEqual(1);
  if (!answers.includes("ok")) expect(await write("customer2", "pro2", 1)).toBe("ok"); // the columns may be refused altogether
  const [one] = await written("customer2");
  expect(one).toMatchObject({ counts: true, again: false });
  await (await dbAs("customer2")).from("reviews").update({ counts: false }).eq("id", one.id); // refused or ignored
  expect((await written("customer2"))[0].counts).toBe(true);

  // Taken down for a reason: time and a new look do not open the way to another one
  await must(root.from("reviews").update({ status: "removed", removed_reason: "insult" }).eq("id", one.id).select("id"));
  await pass("customer2", 400);
  await sawPhone("customer2", "pro2");
  expect(await write("customer2", "pro2", 5)).toBe("review_too_soon");
});

test("Χ98 three windows at the same moment leave one review", async () => {
  await sawPhone("customer2", "pro2");
  const answers = await Promise.all([1, 2, 3, 4].map((n) => write("customer2", "pro2", n)));
  expect(answers.filter((a) => a === "ok")).toHaveLength(1);
  expect(await written("customer2")).toHaveLength(1);
});

test("Χ99 one message after a look, once, and never to somebody who has written", async () => {
  const uid = (await dbAs("customer2")).uid, p = await pro("pro2");
  const run = async () => { const { error } = await root.rpc("run_review_requests", { p_hour: 12 }); expect(error).toBeNull(); };
  const messages = async () => (await must(root.from("notifications").select("id").eq("user_id", uid).eq("kind", "phone_review"))).length;
  const look = (days: number) => must(root.from("person_events").insert({ user_id: uid, type: "phone_revealed", professional_id: p.id, created_at: ago(days) }).select("id"));
  await look(4); await run(); await run();
  expect(await messages()).toBe(1);
  // They never wrote: a new look is no reason to ask again
  await must(root.from("person_events").update({ created_at: ago(50) }).eq("user_id", uid).in("type", ["phone_revealed", "review_asked"]).select("id"));
  await look(4); await run();
  expect(await messages()).toBe(1);
  // They wrote long ago, and looked again 4 days ago: one review each, so nothing to ask
  await must(root.from("person_events").delete().eq("user_id", uid).eq("type", "review_asked").select("id"));
  await must(root.from("notifications").delete().eq("user_id", uid).select("id"));
  await must(root.from("reviews").insert({ professional_id: p.id, customer_id: await customerId("customer2"), rating: 4, type: "phone", weight: 1, status: "active", created_at: ago(400) }).select("id"));
  await run();
  expect(await messages()).toBe(0);
});
