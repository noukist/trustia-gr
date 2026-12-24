// The history of each person, and their yes or no to news and offers (migration 030)
import { test, expect, pro, root, must, cleanSlate, dbAs, visitor, makeBooking, hasMigration } from "./lib";
import { OFFERS_TEXT } from "../../lib/consent";

test.skip(!hasMigration("030"), "history and consent come with migration 030");
test.beforeEach(cleanSlate);

const refused = (r: { data: unknown; error: unknown }) => r.error !== null || (r.data as unknown[] | null)?.length === 0;
const answers = async (uid: string) =>
  must(root.from("consents").select("text_id, granted, source, locale").eq("user_id", uid).order("id"));

test("Π10 never asked about offers: no pop-up anywhere, the switch in the profile is off and keeps each answer", async ({ as }) => {
  const { uid } = await dbAs("customer2");
  await must(root.from("consents").delete().eq("user_id", uid).select("id"));
  const page = await as("customer2");
  // The pop-up used to cover the search on the home page and the tabs of the dashboard
  for (const path of ["/", "/my-bookings", "/profile"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Θέλεις νέα και προσφορές;" })).toHaveCount(0);
  }
  expect(await answers(uid)).toEqual([]); // looking at pages is not an answer

  const offers = page.locator("#offers-emails input");
  await expect(offers).not.toBeChecked();
  await offers.click();
  const yes = { text_id: OFFERS_TEXT.id, granted: true, source: "settings", locale: "el" };
  await expect.poll(() => answers(uid)).toEqual([yes]);
  await page.reload();
  await expect(offers).toBeChecked();
  await offers.click();
  // The earlier yes stays: we can show what held on each day
  await expect.poll(() => answers(uid)).toEqual([yes, { ...yes, granted: false }]);
  expect((await must(root.from("customers").select("marketing_consent").eq("user_id", uid).single())).marketing_consent).toBe(false);
});

test("Χ20 nobody says yes for someone else, and nobody rewrites an answer", async () => {
  const c = await dbAs("customer"), other = await dbAs("pro");
  const say = { p_text_id: OFFERS_TEXT.id, p_granted: true, p_source: "settings", p_locale: "el" };
  expect((await visitor().rpc("set_consent", say)).error).not.toBeNull();
  expect((await c.rpc("record_consent", { ...say, p_user_id: other.uid })).error).not.toBeNull();
  expect(refused(await c.from("consents").insert({ user_id: other.uid, text_id: OFFERS_TEXT.id, granted: true, source: "settings", locale: "el" }).select())).toBe(true);
  expect(refused(await c.from("customers").update({ marketing_consent: true }).eq("user_id", c.uid).select("id"))).toBe(true);
  expect((await other.rpc("set_consent", say)).error).toBeNull();
  expect(refused(await c.from("consents").select("id").eq("user_id", other.uid))).toBe(true);
  expect(refused(await other.from("consents").update({ granted: false }).eq("user_id", other.uid).select())).toBe(true);
  expect(refused(await other.from("consents").delete().eq("user_id", other.uid).select())).toBe(true);
});

test("Α4 the admin sees what each person did, and only the admin", async () => {
  const c = await dbAs("customer"), p = await pro("pro");
  await makeBooking("customer", "pro");
  await must(c.rpc("reveal_phone", { p_professional_id: p.id })); // only a number that was opened is noted
  await must(c.rpc("increment_phone_reveal", { prof_id: p.id }).then((r) => ({ ...r, data: true })));
  await must(c.rpc("increment_phone_reveal", { prof_id: p.id }).then((r) => ({ ...r, data: true })));
  const mine = (who: typeof c) => who.from("person_events").select("type").eq("user_id", c.uid).eq("professional_id", p.id);
  const seen = (await must(mine(await dbAs("admin")))).map((e) => e.type);
  expect(seen).toContain("booking_requested");
  expect(seen.filter((t) => t === "phone_revealed")).toHaveLength(1); // twice in one day is one line
  for (const who of [c, await dbAs("pro"), visitor() as typeof c]) expect(refused(await mine(who))).toBe(true);
});
