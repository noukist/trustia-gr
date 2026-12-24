// The dashboard says what the profile still needs, up to the first reviews,
// and visitors say which service is missing (migration 115).
import { test, expect, root, must, cleanSlate, dbAs, visitor, customerId, pro, type Person } from "./lib";

test.beforeEach(cleanSlate);

const suggest = async (name: string, db = visitor()) => (await db.rpc("suggest_service", { p_name: name })).error?.message ?? "ok";
const wanted = async () => must(root.from("missing_services").select("name, times").order("name"));
const forget = async () => { await must(root.from("missing_services").delete().neq("key", "").select("key")); };

test("Ε20 one step at a time: each leads to its place, and is done by itself", async ({ as }) => {
  const p = await pro("pro3");
  const services = await must(root.from("professional_services").select("id, price").eq("professional_id", p.id)) as { id: string; price: number }[];
  const before = await must(root.from("professionals").select("avatar_url, bio, price_text").eq("id", p.id).single());
  const page = await as("pro3");
  const card = page.getByRole("region", { name: "Το προφίλ σου" });
  try {
    await must(root.from("professionals").update({ avatar_url: null, bio: null, price_text: null }).eq("id", p.id).select("id"));
    await must(root.from("portfolio_photos").delete().eq("professional_id", p.id).select("id"));
    await must(root.from("professional_services").update({ price: 0 }).eq("professional_id", p.id).select("id")); // a service without a price is not a price
    await page.goto("/dashboard");
    await expect(card.getByText("Βάλε μια φωτογραφία σου")).toBeVisible();
    await expect(card.getByText("0 από 5 έτοιμα")).toBeVisible();
    await expect(card.getByText("ώρες που δουλεύεις")).toHaveCount(0); // this one is only called by phone
    await expect(card.getByRole("link", { name: "Βάλε φωτογραφία" })).toHaveAttribute("href", /tab=profile/);

    await must(root.from("professionals").update({ avatar_url: "/x.png", bio: "Καθαρίζω σπίτια από το 2010.", price_text: "από 40€" }).eq("id", p.id).select("id"));
    await must(root.from("portfolio_photos").insert({ professional_id: p.id, photo_url: "/x.png" }).select("id"));
    await page.reload();
    await expect(card.getByText("Ζήτησε την πρώτη σου κριτική")).toBeVisible();
    await expect(card.getByText("4 από 5 έτοιμα")).toBeVisible();
    await card.getByRole("link", { name: "Στείλε link" }).click();
    await expect(page).toHaveURL(/tab=reviews/);

    for (const [i, who] of (["customer", "customer2", "newcomer"] as Person[]).entries()) {
      await must(root.from("reviews").insert({ professional_id: p.id, customer_id: await customerId(who), rating: 4, type: "invitation", weight: 1, status: "active" }).select("id"));
      await page.goto("/dashboard");
      await expect(card.getByText(i < 2 ? `Έχεις ${i + 1} από τις 3 πρώτες κριτικές` : "Όλα έτοιμα.")).toBeVisible();
    }
  } finally {
    for (const s of services) await must(root.from("professional_services").update({ price: s.price }).eq("id", s.id).select("id"));
    await must(root.from("professionals").update(before as object).eq("id", p.id).select("id"));
    await must(root.from("portfolio_photos").delete().eq("professional_id", p.id).select("id"));
  }
});

test("Ε21 a full calendar without hours: that comes first", async ({ as }) => {
  const p = await pro("pro");
  const hours = await must(root.from("availability_slots").select("*").eq("professional_id", p.id)) as object[];
  const page = await as("pro");
  try {
    await must(root.from("availability_slots").delete().eq("professional_id", p.id).select("id"));
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Το προφίλ σου" }).getByRole("link", { name: "Βάλε ώρες" })).toHaveAttribute("href", /tab=availability/);
  } finally {
    if (hours.length) await must(root.from("availability_slots").insert(hours).select("id"));
  }
});

test("Α20 a visitor says what is missing, and the admin makes it a category from there", async ({ page, as }) => {
  await forget();
  // From the search of the homepage, with what they typed
  await page.goto("/");
  await page.getByRole("combobox", { name: "Τι χρειάζεσαι;" }).fill("επισκευή ποδηλάτων");
  await page.getByText("Πες μας ότι λείπει").click();
  const field = page.getByLabel(/Αν δεν βρήκες αυτό που ψάχνεις/);
  await expect(field).toHaveValue("επισκευή ποδηλάτων");
  await page.getByRole("button", { name: "Στείλε" }).click();
  await expect(page.getByText("Το κρατήσαμε: «επισκευή ποδηλάτων»")).toBeVisible();

  // Something we have: shown instead of sent, unless they insist
  await page.goto("/services");
  await field.fill("υδραυλικος");
  await page.getByRole("button", { name: "Στείλε" }).click();
  await expect(page.getByText("Μήπως ψάχνεις:")).toBeVisible();
  await expect(page.locator("#missing").getByRole("link", { name: "Υδραυλικός" })).toHaveAttribute("href", /category=plumber/);
  expect(await wanted()).toEqual([{ name: "επισκευή ποδηλάτων", times: 1 }]);

  const admin = await as("admin");
  await admin.goto("/admin?tab=categories");
  const box = admin.getByRole("region", { name: "Τι λείπει, λένε οι επισκέπτες" });
  await expect(box.getByText("1 φορά")).toBeVisible();
  await box.getByRole("button", { name: "Φτιάξε κατηγορία" }).click();
  await expect(admin.locator("form input").first()).toHaveValue("επισκευή ποδηλάτων");
  await admin.getByRole("button", { name: "Άκυρο" }).click();
  await box.getByRole("button", { name: "Κρύψε" }).click();
  await expect(box.getByText("επισκευή ποδηλάτων")).toHaveCount(0);
  await box.getByRole("button", { name: "Δείξε και όσα έκρυψες (1)" }).click();
  await expect(box.getByText("επισκευή ποδηλάτων")).toBeVisible();
  await forget();
});

test("Χ63 the field takes only names, counts the same one once, and only staff read them", async () => {
  await forget();
  for (const bad of ["", "  ", "αβ", "12", "maria@trustia.test", "6900000000", "Κάλεσε 210 1234567", "www.trustia.gr", "https://x", "<b>πλύσιμο</b>", "α".repeat(61), "!!!???"])
    expect(await suggest(bad), bad).toBe("bad_name");
  expect(await Promise.all(["Τεχνικός Η/Υ", "τεχνικος  η υ", "ΤΕΧΝΙΚΟΣ Η.Υ", "Τεχνικός Η/Υ"].map((n) => suggest(n)))).toEqual(["ok", "ok", "ok", "ok"]);
  const rows = await wanted() as { times: number }[];
  expect(rows).toHaveLength(1);
  expect(rows[0].times).toBe(4);

  // Not to be read or changed around the functions, by anyone
  for (const db of [visitor(), await dbAs("customer"), await dbAs("pro")]) {
    expect((await db.from("missing_services").select("*")).error).not.toBeNull();
    expect((await db.from("missing_services").insert({ key: "x", name: "x" })).error).not.toBeNull();
    expect((await db.rpc("staff_missing_services")).data ?? []).toEqual([]);
    expect((await db.rpc("staff_hide_missing_service", { p_key: "τεχνικοσ η υ", p_hidden: true })).error).not.toBeNull();
  }
  // Many new names at once: 50 an hour, also when they come together
  const flood = await Promise.all(Array.from({ length: 70 }, (_, i) => suggest(`Δουλειά ${"αβγδεζηθικ"[i % 10]}${"λμνξοπρ"[Math.floor(i / 10)]}`)));
  expect(flood.filter((r) => r === "ok")).toHaveLength(49);
  expect(new Set(flood)).toEqual(new Set(["ok", "too_many"]));
  expect(await suggest("Τεχνικός Η/Υ")).toBe("ok"); // one that is known still counts

  // A full list makes room instead of closing: the least wanted and oldest goes
  await forget();
  const old = "2026-01-01T00:00:00Z";
  await must(root.from("missing_services").insert(Array.from({ length: 2000 }, (_, i) => ({ key: `γεματο ${i}`, name: `Γεμάτο ${i}`, times: i === 0 ? 5 : 1, first_at: old, last_at: i === 1 ? "2025-01-01T00:00:00Z" : old }))).select("key"));
  expect(await suggest("Επισκευή ποδηλάτων")).toBe("ok");
  const kept = await root.from("missing_services").select("key", { count: "exact" }).in("key", ["γεματο 0", "γεματο 1", "επισκευη ποδηλατων"]);
  expect(kept.data!.map((r) => r.key).sort()).toEqual(["γεματο 0", "επισκευη ποδηλατων"]);
  expect((await root.from("missing_services").select("key", { count: "exact", head: true })).count).toBe(2000);

  // Once the category exists, it is no longer missing
  await forget();
  await suggest("ΥΔΡΑΥΛΙΚΟΣ"); await suggest("Επισκευή ποδηλάτων");
  const admin = await dbAs("admin");
  expect(((await admin.rpc("staff_missing_services")).data as { name: string }[]).map((r) => r.name)).toEqual(["Επισκευή ποδηλάτων"]);
  await forget();
});
