// =============================================================
// tests/copy/lib.ts: shared by every test of the full check
// =============================================================
// Refuses anything but the copy: the addresses come from .env.copy
// (made by tests/local/copy.mjs) and must be on this computer.
// =============================================================
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PASSWORD, PEOPLE } from "../local/people.mjs";

export { expect, PASSWORD, PEOPLE };
export type Person = keyof typeof PEOPLE;

const env = Object.fromEntries(
  readFileSync(join(__dirname, "..", "..", ".env.copy"), "utf8")
    .split("\n").filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
) as Record<string, string>;

export const API  = env.NEXT_PUBLIC_SUPABASE_URL;
export const KEY  = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const MAIL = env.COPY_MAIL_URL;
for (const address of [API, MAIL, process.env.COPY_SITE_URL ?? "http://localhost:3100"])
  if (!["localhost", "127.0.0.1"].includes(new URL(address).hostname))
    throw new Error(`The full check runs only on the copy, not on ${address}`);

/** Is this change of the database part of the code being checked? */
export const hasMigration = (number: string) =>
  readdirSync(join(__dirname, "..", "..", "supabase", "migrations")).some((f) => f.startsWith(number + "_"));

// ── Straight to the database, the way an attacker without our pages would ──
const client = (key: string) => createClient(API, key, { auth: { persistSession: false, autoRefreshToken: false } });
/** Sees and changes everything. Only for preparing a test and looking at the result */
export const root = client(env.COPY_SERVICE_KEY);
export const visitor = () => client(KEY);

export type Signed = SupabaseClient & { uid: string };
const signed = new Map<Person, Signed>();
/** A person's own connection to the database */
export async function dbAs(person: Person): Promise<Signed> {
  if (!signed.has(person)) {
    const c = visitor();
    const { data, error } = await c.auth.signInWithPassword({ email: PEOPLE[person].email, password: PASSWORD });
    if (error) throw error;
    signed.set(person, Object.assign(c, { uid: data.user.id }) as unknown as Signed);
  }
  return signed.get(person)!;
}

/** Fails loudly when the preparation itself goes wrong */
export async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

export const customerId = async (p: Person) =>
  (await must(root.from("customers").select("id").eq("user_id", (await dbAs(p)).uid).single())).id as string;
export const pro = async (p: Person) =>
  (await must(root.from("professionals").select("*").eq("user_id", (await dbAs(p)).uid).single())) as
    { id: string; slug: string; phone: string; email: string; category_id: string; user_id: string };

/** Day after tomorrow and later, as YYYY-MM-DD in Greek time */
export const day = (ahead: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(Date.now() + ahead * 86_400_000);

/** A booking as the site itself would save it */
export async function makeBooking(who: Person, whom: Person, extra: Record<string, unknown> = {}) {
  return must(root.from("bookings").insert({
    customer_id: await customerId(who), professional_id: (await pro(whom)).id,
    customer_name: PEOPLE[who].name, booking_date: day(3), booking_mode: "date", status: "pending", ...extra,
  }).select("*").single()) as Promise<{ id: string; status: string }>;
}
export const bookingStatus = async (id: string) =>
  (await must(root.from("bookings").select("status").eq("id", id).single())).status as string;

/** Every test starts without bookings and reviews of an earlier one */
export async function cleanSlate() {
  const all = "00000000-0000-0000-0000-000000000000";
  for (const table of ["review_photos", "reviews", "bookings", "notifications", "favorites", "reports"])
    await must(root.from(table).delete().neq("id", all).select("id"));
  // A story in English leaves the customer's messages in English
  await must(root.from("customers").update({ language: "el" }).eq("language", "en").select("user_id"));
}

/** The database remembers a deleted review for a while (migration 050), also from an earlier run on this copy.
 *  The table is in a schema that the API does not publish. */
export function forgetDeletedReviews() {
  execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"],
    { input: "DELETE FROM private.deleted_reviews;", stdio: ["pipe", "ignore", "inherit"] });
}

/** The person opened the phone number here: a review needs that, a booking or a link (migration 140) */
export async function sawPhone(who: Person, whom: Person) {
  await must(root.from("person_events").insert({ user_id: (await dbAs(who)).uid, type: "phone_revealed", professional_id: (await pro(whom)).id }).select("id"));
}

// ── Buttons of a booking ──────────────────────────────────────
// Two names each: before and after the bookings page of migration 031.
// The first name can go once 031 is on master.
export const SENT = /Αίτημα Υποβλήθηκε!|Το αίτημα στάλθηκε!/;
export const SEND_HOUR = /Κλείδωσε Ραντεβού|Αποστολή αιτήματος/;
/** Cancelling and declining may first ask for a reason */
async function pressWithReason(page: Page, name: RegExp) {
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name }).first().click();
  await page.getByRole("button", { name: "Άλλος λόγος" }).click({ timeout: 3000 }).catch(() => {});
}
export const press = {
  accept:  (page: Page) => page.getByRole("button", { name: /Επιβεβαίωση|^Δέχομαι/ }).first().click(),
  done:    (page: Page) => page.getByRole("button", { name: /Ολοκλήρωση|Η δουλειά έγινε/ }).first().click(),
  decline: (page: Page) => pressWithReason(page, /Άρνηση|Δεν μπορώ/),
  cancel:  (page: Page) => pressWithReason(page, /Ακύρωση/),
};

// ── The site, as a person sees it ─────────────────────────────
const states = new Map<Person, Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>>();

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(password);
  await page.locator("form button[type=submit]").click();
}

type Fixtures = {
  /** Opens a separate browser window signed in as this person */
  as: (person: Person) => Promise<Page>;
  /** Unexpected errors of any window opened in the test. Checked at the end */
  problems: string[];
};

export function watch(page: Page, problems: string[]) {
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 500 && r.url().includes("localhost")) problems.push(`${r.status()} ${r.url()}`);
  });
}

export const test = base.extend<Fixtures>({
  problems: async ({}, provide) => {
    const list: string[] = [];
    await provide(list);
    expect(list, "errors that the pages threw on the way").toEqual([]);
  },
  page: async ({ page, problems }, provide) => { watch(page, problems); await provide(page); },
  as: async ({ browser, problems, baseURL }, provide) => {
    const open: Page[] = [];
    await provide(async (person) => {
      const options = { baseURL, locale: "el-GR", timezoneId: "Europe/Athens" };
      if (!states.has(person)) {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await signIn(page, PEOPLE[person].email);
        await page.waitForURL((u) => !u.pathname.includes("/login"));
        states.set(person, await context.storageState());
        await context.close();
      }
      const page = await (await browser.newContext({ ...options, storageState: states.get(person) })).newPage();
      watch(page, problems);
      open.push(page);
      return page;
    });
    for (const page of open) await page.context().close();
  },
});

/** The newest email to an address, from the copy's own email catcher */
export async function newestEmail(to: string, after = 0): Promise<{ subject: string; html: string; link: string }> {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const hit = list.messages?.find((m: { Created: string }) => Date.parse(m.Created) >= after);
    if (hit) {
      const mail = await (await fetch(`${MAIL}/api/v1/message/${hit.ID}`)).json();
      const link = mail.HTML.match(/href="([^"]*token_hash=[^"]*)"/)?.[1]?.replaceAll("&amp;", "&") ?? "";
      return { subject: mail.Subject, html: mail.HTML, link };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email to ${to}`);
}
