// =============================================================
// 38-phone-first.spec.ts
// =============================================================
// What Stathi decided on 24 December 2026 (migrations 180 to 182): the phone
// for every trade, bookings only where the admin opens them, one review for
// each person, a favourite review, and who sees how often a phone was opened.
//
// On the copy the bookings are open for every trade except cleaning (Anna,
// pro3), which stays as every trade starts on live.
// =============================================================

import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { PASSWORD, bookingStatus, cleanSlate, customerId, day, dbAs, expect, forgetDeletedReviews, makeBooking, must, PEOPLE, pro, root, sawPhone, signIn, test, visitor } from "./lib";

const PHONE = { width: 375, height: 740 };
const ASK = "Αν έρθει, γράψε δυο λόγια. Έτσι βρίσκουμε όλοι τους καλύτερους.";
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  mkdirSync(process.env.SHOTS, { recursive: true });
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const setMode = async (id: string, booking_mode: string) =>
  must(root.from("professionals").update({ booking_mode }).eq("id", id).select("id"));

/** An account made for one story, signed in to the database */
async function somebody(email: string) {
  const { data, error } = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  const db = visitor();
  expect((await db.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  const { id } = await must(root.from("customers").select("id").eq("user_id", data.user!.id).single()) as { id: string };
  return { uid: data.user!.id, customer_id: id, db };
}

test.beforeEach(async () => { await cleanSlate(); forgetDeletedReviews(); });

test("Τ1 a trade as it starts: Anna chose a calendar, the customer sees only the phone, and nobody gets around it", async ({ as }) => {
  const anna = await pro("pro3");
  await setMode(anna.id, "full");
  try {
    const maria = await as("customer");
    await maria.setViewportSize(PHONE);
    await maria.goto(`/professional/${anna.slug}`);
    await expect(maria.getByText(ASK)).toHaveCount(0); // asked only after the number opens
    await maria.getByRole("button", { name: /τηλέφωνο|Κάλεσ/i }).filter({ visible: true }).first().click();
    await expect(maria.getByText(ASK).filter({ visible: true })).toBeVisible();
    await expect(maria.getByRole("button", { name: /ραντεβού/i })).toHaveCount(0);
    await expect(maria.getByText("Κλείνει ραντεβού online")).toHaveCount(0);
    await shot(maria, "1-phone-only");

    // By hand, past the page
    const c = await dbAs("customer");
    const mine = await customerId("customer");
    expect((await c.from("bookings").insert({ customer_id: mine, professional_id: anna.id, booking_date: day(3), description: "Με το χέρι", status: "pending" })).error?.message).toBe("not_bookable");

    expect(await must(root.from("bookings").select("id"))).toEqual([]);
  } finally { await setMode(anna.id, "contact"); }
});

test("Τ2 a booking from before goes on: Anna finds it, accepts it, and Maria sees it", async ({ as }) => {
  const anna = await pro("pro3");
  await setMode(anna.id, "date");
  try {
    const none = await as("pro3");
    await none.goto("/dashboard");
    await expect(none.getByText("Κρατήσεις", { exact: true })).toHaveCount(0); // nothing there, nothing to show
    const b = await makeBooking("customer", "pro3", { status: "pending", booking_date: day(4) });
    await none.goto("/dashboard");
    await expect(none.getByText("Κρατήσεις", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    expect((await (await dbAs("pro3")).from("bookings").update({ status: "confirmed" }).eq("id", b.id)).error).toBeNull();
    expect(await bookingStatus(b.id)).toBe("confirmed");
    const maria = await as("customer");
    await maria.goto(`/bookings/${b.id}`);
    await expect(maria.getByText("Άννα Καθαρισμού").first()).toBeVisible();

    // Done: the next one is a call, not a form
    await must(root.from("bookings").update({ status: "completed", booking_date: day(-2) }).eq("id", b.id).select("id"));
    await maria.reload();
    await expect(maria.getByRole("link", { name: "Κάλεσε ξανά" })).toHaveAttribute("href", new RegExp(`/professional/${anna.slug}$`));
    await expect(maria.getByRole("link", { name: "Κλείσε ξανά" })).toHaveCount(0);
  } finally { await setMode(anna.id, "contact"); }
});

test("Τ3 the admin closes the bookings of a trade and opens them again; the profile follows at once", async ({ as }) => {
  const nikos = await pro("pro"), boss = await as("admin"), maria = await as("customer");
  await maria.setViewportSize(PHONE);
  const turn = async (on: boolean) => {
    await boss.goto("/admin?tab=categories");
    await boss.getByRole("button", { name: /Υδραυλικός/ }).first().click();
    await boss.getByRole("checkbox", { name: /Δέχεται online ραντεβού/ }).setChecked(on);
    if (!on) await shot(boss, "2-admin-trade");
    await boss.getByRole("button", { name: /Αποθήκευσ/ }).click();
    await expect.poll(async () => (await must(root.from("categories").select("online_booking").eq("id", "plumber").single()) as { online_booking: boolean }).online_booking).toBe(on);
  };
  const book = maria.getByRole("button", { name: /ραντεβού/i }).filter({ visible: true });
  await maria.goto(`/professional/${nikos.slug}`);
  await expect(book.first()).toBeVisible();
  try {
    await turn(false);
    await expect(async () => { await maria.reload(); await expect(book).toHaveCount(0, { timeout: 2000 }); }).toPass();
    expect((await must(root.from("professionals").select("booking_mode").eq("id", nikos.id).single()) as { booking_mode: string }).booking_mode).toBe("full"); // kept for later
  } finally { await turn(true); }
  await expect(async () => { await maria.reload(); await expect(book.first()).toBeVisible({ timeout: 2000 }); }).toPass();
  // Only staff turn it
  await (await dbAs("pro3")).from("categories").update({ online_booking: true }).eq("id", "house-cleaning");
  expect((await must(root.from("categories").select("online_booking").eq("id", "house-cleaning").single()) as { online_booking: boolean }).online_booking).toBe(false);
});

test("Τ4 a cleaner registers in three steps and is not asked about bookings", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/register/professional?category=house-cleaning");
  await expect(page.getByText(/Βήμα 1 από 3/)).toBeVisible();
  await page.getByRole("button", { name: "Επόμενο" }).click();
  await expect(page.getByRole("heading", { name: "Τα στοιχεία σου" })).toBeVisible();
  await expect(page.getByText(/Βήμα 2 από 3/)).toBeVisible();
  await expect(page.getByText("Πώς θέλεις να κλείνεις δουλειές;")).toHaveCount(0);
});

test("Τ5 one mailbox is one person: +2 and dots open no second review, another address does", async ({ page }) => {
  const p = await pro("pro2"), box = `maria.k${Date.now()}`;
  const write = async (who: Awaited<ReturnType<typeof somebody>>, rating: number) => {
    await must(root.from("person_events").insert({ user_id: who.uid, type: "phone_revealed", professional_id: p.id }).select("id"));
    return (await who.db.from("reviews").insert({ professional_id: p.id, customer_id: who.customer_id, rating })).error?.message ?? "ok";
  };
  const people = [];
  try {
    const first = await somebody(`${box}@example.com`), plus = await somebody(`${box}+2@example.com`), other = await somebody(`${box}x@example.com`);
    people.push(first, plus, other);
    expect(await write(first, 1)).toBe("ok");
    expect(await write(plus, 1)).toBe("review_too_soon");
    expect(await write(other, 4)).toBe("ok"); // a different address is a different person: known, and accepted
    await page.setViewportSize(PHONE);
    await signIn(page, `${box}+2@example.com`, PASSWORD);
    await page.waitForURL((u) => !u.pathname.includes("/login"));
    await page.goto(`/professional/${p.slug}`);
    await expect(page.getByRole("button", { name: "Γράψε κριτική" })).toHaveCount(0);

    // The first one deletes: the second address waits too
    await must(first.db.from("reviews").delete().eq("customer_id", first.customer_id).select("id"));
    expect(await write(plus, 1)).toBe("wait_after_delete");

    // Neither does a professional praise themselves that way
    const self = await somebody(PEOPLE.pro2.email.replace("@", `+${Date.now()}@`));
    people.push(self);
    expect(await write(self, 5)).toMatch(/cannot review themselves/);
  } finally { for (const w of people) await root.auth.admin.deleteUser(w.uid); }
});

test("Τ6 the favourite: first and labelled, hides nothing, and leaves when its author changes it", async ({ as, page }) => {
  const p = await pro("pro2");
  await sawPhone("customer", "pro2"); await sawPhone("customer2", "pro2");
  const write = async (who: "customer" | "customer2", rating: number, text: string) =>
    must((await dbAs(who)).from("reviews").insert({ professional_id: p.id, customer_id: await customerId(who), rating, text }).select("id"));
  await write("customer", 5, "Ήρθε στην ώρα της.");
  await write("customer2", 2, "Άργησε μία ώρα.");
  const first = () => page.locator("[id^=review-]").first();
  await page.setViewportSize(PHONE);
  await page.goto(`/professional/${p.slug}`);
  await expect(first()).toContainText("Άργησε μία ώρα.");

  const eleni = await as("pro2");
  await eleni.setViewportSize(PHONE);
  await eleni.goto("/dashboard?tab=reviews");
  await eleni.getByRole("button", { name: "Βάλ’ την πρώτη" }).last().click();
  await expect(eleni.getByText("Φαίνεται πρώτη στο προφίλ σου")).toHaveCount(1);
  await eleni.getByText("Φαίνεται πρώτη στο προφίλ σου").scrollIntoViewIfNeeded();
  await shot(eleni, "4-pick");
  await page.reload();
  await expect(first()).toContainText("Ήρθε στην ώρα της.");
  await expect(page.getByText("Την ξεχώρισε ο επαγγελματίας")).toHaveCount(1);
  await expect(page.locator("[id^=review-]")).toHaveCount(2);
  await first().scrollIntoViewIfNeeded();
  await shot(page, "5-favourite");
  const stars = await must(root.from("professionals").select("rating, review_count").eq("id", p.id).single()) as { rating: number; review_count: number };
  expect(stars).toEqual({ rating: 3.5, review_count: 2 });

  // Not for somebody else's reviews, and not by writing the column
  const id = (await must(root.from("reviews").select("id").eq("rating", 2).single()) as { id: string }).id;
  for (const who of ["pro", "customer2"] as const) {
    expect((await (await dbAs(who)).rpc("pick_favourite_review", { p_review_id: id })).error?.message).toBe("not_yours");
    await (await dbAs(who)).from("reviews").update({ favourite: true }).eq("id", id);
  }
  expect((await visitor().rpc("pick_favourite_review", { p_review_id: id })).error).not.toBeNull();
  expect(await must(root.from("reviews").select("rating").eq("favourite", true))).toEqual([{ rating: 5 }]);

  // Maria changes her mind: a bad review does not stay on top as the favourite
  await must((await dbAs("customer")).from("reviews").update({ rating: 1 }).eq("customer_id", await customerId("customer")).select("id"));
  expect(await must(root.from("reviews").select("id").eq("favourite", true))).toEqual([]);
});

test("Τ7 how often the phone opened: times for the professional, times and people for the admin", async ({ as }) => {
  const p = await pro("pro3");
  await must(root.from("person_events").delete().eq("professional_id", p.id).eq("type", "phone_revealed").select("id"));
  for (const who of ["customer", "customer2", "pro3"] as const) await must(root.from("phone_reveal_limits").delete().eq("user_id", (await dbAs(who)).uid).select("user_id"));
  await must(root.from("professionals").update({ phone_reveals: 0 }).eq("id", p.id).select("id"));
  const open = async (who: "customer" | "customer2" | "pro3", times: number) => {
    const db = await dbAs(who);
    await db.rpc("increment_phone_reveal", { prof_id: p.id }); // before the number opened: counts nothing
    await must(db.rpc("reveal_phone", { p_professional_id: p.id }));
    for (let i = 0; i < times; i++) expect((await db.rpc("increment_phone_reveal", { prof_id: p.id })).error).toBeNull();
  };
  await open("customer", 2); await open("customer2", 1);
  await open("pro3", 4); // her own looks are nobody who found her

  const anna = await as("pro3");
  await anna.setViewportSize(PHONE);
  await anna.goto("/dashboard");
  await expect(anna.getByText("Άνοιξαν το τηλέφωνό σου 3 φορές")).toBeVisible();
  await expect(anna.getByText(/2 άνθρωποι/)).toHaveCount(0);
  await anna.getByText("Άνοιξαν το τηλέφωνό σου 3 φορές").scrollIntoViewIfNeeded();
  await shot(anna, "6-times");
  // Nor by asking the database
  expect((await (await dbAs("pro3")).rpc("staff_phone_counts", { p_ids: [p.id] })).data ?? []).toEqual([]);
  expect((await visitor().rpc("staff_phone_counts", { p_ids: [p.id] })).error).not.toBeNull();

  const boss = await as("admin");
  await boss.goto("/admin?tab=professionals");
  const line = boss.getByText("Άνοιξαν το τηλέφωνο 3 φορές, 2 άνθρωποι");
  await expect(line).toBeVisible();
  await line.scrollIntoViewIfNeeded();
  await shot(boss, "7-admin-times-and-people");
});
