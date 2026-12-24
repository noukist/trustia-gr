// "Report" on a single review (migration 086): it reaches the admin, it
// hides nothing, and nobody can flood us with reports.
import { test, expect, root, must, cleanSlate, dbAs, visitor, customerId, pro, type Person } from "./lib";

test.beforeEach(cleanSlate);

async function reviewBy(who: Person, whom: Person, text: string) {
  return (await must(root.from("reviews").insert({
    professional_id: (await pro(whom)).id, customer_id: await customerId(who), rating: 1, type: "user", weight: 0.5, status: "active", text,
  }).select("id").single()) as { id: string }).id;
}
const report = async (who: Person, target_type: string, target_id: string, extra: Record<string, unknown> = {}) => {
  const db = await dbAs(who);
  return (await db.from("reports").insert({ reporter_id: db.uid, target_type, target_id, reason: "spam", ...extra })).error?.message ?? "ok";
};

test("Ζ20 the professional reports a review; it stays, and the admin sees it whole", async ({ as }) => {
  const id = await reviewBy("customer", "pro2", "Χάλια δουλειά, δεν ήρθε ποτέ");
  const boss = await as("pro2");
  await boss.goto("/dashboard?tab=reviews");
  await boss.getByRole("button", { name: "Αναφορά" }).click();
  const box = boss.getByRole("dialog", { name: "Αναφορά κριτικής" });
  await box.getByText("Δεν έγινε ποτέ αυτή η δουλειά").click();
  await box.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(box.getByText("η κριτική μένει στη θέση της")).toBeVisible();
  // Once more: told why not, in words
  await boss.reload();
  await boss.getByRole("button", { name: "Αναφορά" }).click();
  await box.getByText("Άλλο").click();
  await box.getByRole("button", { name: "Στείλε την αναφορά" }).click();
  await expect(box.getByText("Το έχεις ήδη αναφέρει")).toBeVisible();

  const admin = await as("admin");
  await admin.goto("/admin?tab=reports");
  await expect(admin.getByText("Η δουλειά δεν έγινε ποτέ")).toBeVisible();
  const link = admin.getByRole("link", { name: "«Χάλια δουλειά, δεν ήρθε ποτέ»" });
  await expect(link).toHaveAttribute("href", new RegExp(`#review-${id}$`));
  expect(await must(root.from("reviews").select("status").eq("id", id).single())).toEqual({ status: "active" });
});

test("Π47 under my own review there is no report button, under others there is", async ({ as }) => {
  await reviewBy("customer", "pro2", "Η δική μου");
  await reviewBy("customer2", "pro2", "Κάποιου άλλου");
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await expect(page.locator("article", { hasText: "Κάποιου άλλου" }).getByRole("button", { name: "Αναφορά" })).toBeVisible();
  await expect(page.locator("article", { hasText: "Η δική μου" }).getByRole("button", { name: "Αναφορά" })).toHaveCount(0);
});

test("Χ58 one open report about the same thing, ten a day, and only about things that exist", async () => {
  const id = await reviewBy("customer", "pro2", "Κείμενο");
  // Five presses at the same moment
  const five = await Promise.all(Array.from({ length: 5 }, () => report("customer2", "review", id)));
  expect(five.sort()).toEqual(["already_reported", "already_reported", "already_reported", "already_reported", "ok"]);
  // Settled: it can be reported again
  await must(root.from("reports").update({ status: "dismissed" }).eq("target_id", id).select("id"));
  expect(await report("customer2", "review", id, { created_at: "2020-01-01T00:00:00Z" })).toBe("ok"); // an old date does not escape the count
  expect(await report("customer2", "review", "11111111-2222-4333-8444-555555555555")).toBe("not_found");
  expect(await report("customer2", "booking", id)).toBe("not_allowed");
  const db = await dbAs("customer2");
  for (let i = 0; i < 8; i++)
    await must(root.from("reports").insert({ reporter_id: db.uid, target_type: "professional", target_id: crypto.randomUUID(), reason: "spam" }).select("id"));
  expect(await report("customer2", "professional", (await pro("pro")).id)).toBe("too_many");
  expect(await report("customer", "professional", (await pro("pro")).id)).toBe("ok"); // somebody else is not held back

  // In somebody else's name, or without an account
  expect((await db.from("reports").insert({ reporter_id: (await dbAs("customer")).uid, target_type: "review", target_id: id, reason: "spam" })).error).not.toBeNull();
  expect((await visitor().from("reports").insert({ reporter_id: db.uid, target_type: "review", target_id: id, reason: "spam" })).error).not.toBeNull();
  // The professional does not learn who reported, and has no list of the admin
  const boss = await dbAs("pro2");
  expect((await boss.from("reports").select("id")).data).toEqual([]);
  expect((await boss.rpc("staff_reports")).data ?? []).toEqual([]);
});
