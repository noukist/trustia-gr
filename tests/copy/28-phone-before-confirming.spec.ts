// Stories Τ: the phone right after signing up, the email confirmed later
// (migration 165, app/actions/pending-account.ts, app/actions/reveal-phone.ts).
//
// Before: a new customer who wanted to call was sent to the mailbox first.
// Now the profile opens with the number. The account still has no session
// until the link of the email is pressed, so these stories also try what
// such a person, or somebody who pretends to be one, must NOT get.
import { execFileSync } from "node:child_process";
import { test, expect, root, must, pro, visitor, cleanSlate, PEOPLE, PASSWORD } from "./lib";

test.beforeEach(cleanSlate);

/** A new account that has not pressed the link of its email */
async function unconfirmed(name: string) {
  const { data, error } = await visitor().auth.signUp({ email: `${name}.${Date.now()}@trustia.test`, password: PASSWORD });
  expect(error).toBeNull();
  expect(data.session).toBeNull();          // the copy asks for confirmation, as live does
  return data.user!.id;
}

/** What the database answers to somebody without a session */
const ask = async (account: string, professional: string) =>
  (await must(visitor().rpc("reveal_phone_before_confirming", { p_account: account, p_professional_id: professional }))) as
    { phone?: string; left?: number; limited?: boolean; confirm?: boolean };

/** A fourth professional: the copy has three, and the limit is three */
async function fourthProfessional() {
  const copy = await must(
    root.from("professionals").select("*").eq("id", (await pro("pro3")).id).single()) as Record<string, unknown>;
  for (const own of ["id", "user_id", "created_at"]) delete copy[own];   // the database gives the new row its own
  const stamp = Date.now();
  const row = await must(root.from("professionals")
    .insert({ ...copy, slug: `tetartos-${stamp}`, email: `tetartos.${stamp}@trustia.test`, phone: "2100000004", phone_reveals: 0 })
    .select("id").single()) as { id: string };
  return row.id;
}

test("Τ1 a stranger presses Phone, signs up, and the number is there without the mailbox", async ({ page }) => {
  const p = await pro("pro3");
  const before = (await must(root.from("professionals").select("phone_reveals").eq("id", p.id).single())).phone_reveals as number;

  await page.goto(`/professional/${p.slug}`);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  await page.locator('a[href*="/register?next="]').first().click();           // the wall's "sign up" link
  await expect(page).toHaveURL(/register\?next=/);

  await page.locator("#email").fill(`viastikos.${Date.now()}@trustia.test`);
  await page.locator("#password").fill(PASSWORD);
  await expect(page.locator("input[type=password], #password")).toHaveCount(1); // one password field
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();

  // Back on the profile, number open, ready to call, and one line about the email
  await expect(page).toHaveURL(new RegExp(`/professional/${p.slug}$`));
  await expect(page.locator(`a[href*="${p.phone}"]`).first()).toBeVisible();
  await expect(page.getByText(/Σου στείλαμε ένα email/).first()).toBeVisible();

  // The professional's count rose by one
  expect((await must(root.from("professionals").select("phone_reveals").eq("id", p.id).single())).phone_reveals).toBe(before + 1);

  // It is not a sign-in: the customer's pages still ask for one
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/login/);
  const cookie = (await page.context().cookies()).find((c) => c.name === "trustia_pending");
  expect(cookie?.httpOnly).toBe(true);
});

test("Τ1β the same on a phone: the bar at the bottom holds the number to press", async ({ browser }) => {
  const p = await pro("pro3");
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`/register?next=${encodeURIComponent(`/professional/${p.slug}`)}`);
  await page.locator("#email").fill(`kinito.${Date.now()}@trustia.test`);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("checkbox").first().check();
  await page.locator("form button[type=submit]").click();
  await expect(page.locator(`a[href^="tel:"]:visible`).first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/professional/${p.slug}$`));
  await context.close();
});

test("Τ2 three different numbers, the fourth waits for the email; the same number again is free", async ({ page }) => {
  const account = await unconfirmed("syllektis");
  const three = [await pro("pro"), await pro("pro2"), await pro("pro3")];
  const fourth = await fourthProfessional();
  try {
    for (const [i, p] of three.entries()) expect(await ask(account, p.id)).toEqual({ phone: p.phone, left: 2 - i });
    expect(await ask(account, fourth)).toEqual({ limited: true });
    expect(await ask(account, three[0].id)).toEqual({ phone: three[0].phone, left: 0 });

    // On the page: the button says that the email comes first, and no number shows
    await page.context().addCookies([{ name: "trustia_pending", value: account, url: "http://localhost:3100", httpOnly: true }]);
    const slug = (await must(root.from("professionals").select("slug").eq("id", fourth).single())).slug as string;
    await page.goto(`/professional/${slug}`);
    await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
    await expect(page.getByText(/πάτησε πρώτα τον σύνδεσμο στο email/).first()).toBeVisible();
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  } finally {
    await root.from("professionals").delete().eq("id", fourth);
  }
});

test("Τ3 an id that is not a fresh unconfirmed account opens nothing", async () => {
  const p = await pro("pro3");
  const refused = { confirm: true };

  // A made-up id, and the id of a confirmed customer (ids are not secret enough to rely on)
  expect(await ask("11111111-2222-4333-8444-555555555555", p.id)).toEqual(refused);
  const confirmed = (await must(root.from("customers").select("user_id").eq("email", PEOPLE.customer.email).single())).user_id as string;
  expect(await ask(confirmed, p.id)).toEqual(refused);

  // Signing up with an address that ALREADY has an account: Supabase answers
  // with an id that belongs to nobody, so it opens nothing
  const again = await visitor().auth.signUp({ email: PEOPLE.customer.email, password: "Allos-Kodikos-2026!" });
  expect(again.data.session).toBeNull();
  if (again.data.user) {
    expect(again.data.user.id).not.toBe(confirmed);
    expect(await ask(again.data.user.id, p.id)).toEqual(refused);
  }
  // …and the owner's password still works
  expect((await visitor().auth.signInWithPassword({ email: PEOPLE.customer.email, password: PASSWORD })).error).toBeNull();

  // An account that never confirmed stops being let in after a day
  const old = await unconfirmed("palios");
  expect((await ask(old, p.id)).phone).toBe(p.phone);
  // Only the database itself can move an account's birthday
  execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"],
    { input: `update auth.users set created_at = now() - interval '25 hours' where id = '${old}'` });
  expect(await ask(old, p.id)).toEqual(refused);

  // Confirming ends it too: from then on the person signs in like everybody else
  const fresh = await unconfirmed("molis");
  await root.auth.admin.updateUserById(fresh, { email_confirm: true });
  expect(await ask(fresh, p.id)).toEqual(refused);
});

test("Τ4 the cookie is good for phones only", async ({ page }) => {
  const account = await unconfirmed("periergos");
  const p = await pro("pro2");
  await page.context().addCookies([{ name: "trustia_pending", value: account, url: "http://localhost:3100", httpOnly: true }]);

  // Every page that needs an account still sends to the sign-in
  for (const path of ["/my-bookings", "/profile", "/dashboard", "/admin"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/login/);
  }

  // No booking, review or favourite in the database without a session
  const nobody = visitor();
  expect((await nobody.from("bookings").insert({ professional_id: p.id, customer_id: account, booking_date: "2031-01-01" })).error).not.toBeNull();
  expect((await nobody.from("reviews").insert({ professional_id: p.id, rating: 1, comment: "x" })).error).not.toBeNull();

  // The list of who opened what is closed to visitors and to signed-in people
  expect((await nobody.from("pending_phone_reveals").select("*")).error).not.toBeNull();
  expect((await nobody.from("pending_phone_reveals").delete().eq("user_id", account)).error).not.toBeNull();

  // Something that is not an account id in the cookie: the wall, as for any visitor
  await page.context().addCookies([{ name: "trustia_pending", value: "not-an-account-id", url: "http://localhost:3100" }]);
  await page.goto(`/professional/${p.slug}`);
  await page.getByRole("button", { name: "Εμφάνιση τηλεφώνου" }).first().click();
  await expect(page.getByText("Σύνδεση ή δωρεάν εγγραφή").first()).toBeVisible();
});
