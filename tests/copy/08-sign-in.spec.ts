// Attacks on the sign-in itself
import { test, expect, visitor, root, newestEmail, signIn, PEOPLE, PASSWORD } from "./lib";

test("Χ16 sign-in never tells whether an email has an account", async () => {
  const wrong = await visitor().auth.signInWithPassword({ email: PEOPLE.customer.email, password: "lathos-kodikos-1" });
  const nobody = await visitor().auth.signInWithPassword({ email: "kanenas@trustia.test", password: "lathos-kodikos-1" });
  expect(wrong.error!.message).toBe(nobody.error!.message);
  for (const email of [PEOPLE.customer.email, "kanenas@trustia.test"])
    expect((await visitor().auth.resetPasswordForEmail(email)).error).toBeNull();
});

test("Χ17 a password link works once, and the new password throws out whoever was signed in", async ({ page }) => {
  const email = `kleidi.${Date.now()}@trustia.test`;
  expect((await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).error).toBeNull();
  const thief = visitor();
  const { data } = await thief.auth.signInWithPassword({ email, password: PASSWORD });
  const start = Date.now() - 1000;
  await visitor().auth.resetPasswordForEmail(email);
  const { link } = await newestEmail(email, start);
  await page.goto(link);
  for (const field of await page.locator("input[type=password]").all()) await field.fill("Kainourgios-2026!");
  await page.locator("form button[type=submit]").click();
  await expect.poll(async () => (await visitor().auth.signInWithPassword({ email, password: "Kainourgios-2026!" })).error).toBeNull();
  const token = new URL(link).searchParams.get("token_hash")!;
  expect((await visitor().auth.verifyOtp({ type: "recovery", token_hash: token })).error).not.toBeNull();
  expect((await visitor().auth.refreshSession({ refresh_token: data.session!.refresh_token })).error, "the thief's session").not.toBeNull();
});

test("Χ18 nobody gives themselves rights through their account's own data", async ({ page }) => {
  const c = visitor();
  await c.auth.signInWithPassword({ email: PEOPLE.customer2.email, password: PASSWORD });
  await c.auth.updateUser({ data: { role: "admin", is_admin: true, roles: ["admin"] } });
  expect((await c.from("contact_messages").select("id")).data ?? []).toEqual([]);
  await signIn(page, PEOPLE.customer2.email);
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto("/admin");
  await expect(page.getByRole("button", { name: "Επαγγελματίες" })).toHaveCount(0);
});

test("Χ19 the email of an account changes only after the new address says yes", async () => {
  const email = `allagi.${Date.now()}@trustia.test`;
  const made = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const c = visitor();
  await c.auth.signInWithPassword({ email, password: PASSWORD });
  await c.auth.updateUser({ email: `allo.${Date.now()}@trustia.test` });
  expect((await root.auth.admin.getUserById(made.data.user!.id)).data.user!.email).toBe(email);
});

test("Ε24 the link of the sign-up email opened twice: the account is still ready, and signed out it leads to the sign-in", async ({ page, context }) => {
  const email = `dyo.fores.${Date.now()}@trustia.test`, start = Date.now() - 1000;
  await page.goto("/register");
  await page.locator("input[type=email]").fill(email);
  for (const field of await page.locator("input[type=password]").all()) await field.fill(PASSWORD);
  for (const box of await page.locator("form input[type=checkbox]").all()) await box.check();
  await page.locator("form button[type=submit]").click();
  const { link } = await newestEmail(email, start);
  const ready = page.getByRole("heading", { name: "Ο λογαριασμός σου είναι έτοιμος" });
  await page.goto(link);
  await expect(ready).toBeVisible();
  await page.reload();
  await expect(ready).toBeVisible();

  await context.clearCookies();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ο σύνδεσμος δεν ισχύει πια" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Σύνδεση" })).toBeVisible();
});
