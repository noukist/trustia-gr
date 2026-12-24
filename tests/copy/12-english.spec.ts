// =============================================================
// tests/copy/12-english.spec.ts
// =============================================================
// For people who live in Greece and do not read Greek:
//   Ξ1  no Greek text on the English pages (names of people excepted)
//   Ξ2  a place typed in English finds the same people as in Greek
//   Ξ3  places are shown in Latin letters, also in the dashboard
//   Ξ4  the English legal pages say that the Greek text applies
//   Ξ5  the pages behind the sign-in, from the menu to every state of a booking
//   Ξ6  a booking by the hour, on a computer: every window of it, from both sides
// =============================================================

import { test, expect, cleanSlate, customerId, day, makeBooking, pro, must, root } from "./lib";
import type { Page } from "@playwright/test";

/** Text, labels and head of the page that still hold Greek letters. lang="el" marks what is Greek on purpose. */
async function greekOn(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate((names) => {
    const greek = /[\u0370-\u03ff\u1f00-\u1fff]/;
    const found: string[] = [];
    const look = (text: string | null) => {
      let rest = text ?? "";
      for (const name of names) rest = rest.replaceAll(name, "");
      // The crowd of 29-search-in-database is deleted, but public pages may show it for 5 minutes more (lib/supabase/public.ts)
      rest = rest.replace(/\S+ Βασιλικός/g, "");
      if (greek.test(rest)) found.push(rest.trim().slice(0, 80));
    };
    look(document.title);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode())
      // The price on a professional's card is their own text. It is passed over and not removed: React would report a page changed under its hands
      if (!n.parentElement?.closest("script, style, [lang=el]") && !(n.nodeValue?.includes("€") && n.parentElement?.closest("a[href*='/professional/'] span"))) look(n.nodeValue);
    for (const el of document.querySelectorAll("[aria-label], [alt], [title], [placeholder], meta[content]"))
      if (!el.closest("[lang=el]")) for (const a of ["aria-label", "alt", "title", "placeholder", "content"]) look(el.getAttribute(a));
    return found;
  }, names);
}

async function peopleNames(): Promise<string[]> {
  const rows = await must(root.from("professionals").select("first_name, last_name"));
  return rows.flatMap((r: { first_name: string; last_name: string }) => [`${r.first_name} ${r.last_name}`, r.first_name, r.last_name]);
}

const PAGES = ["", "/services", "/services?q=zzzz", "/services?category=plumber&location=Αθήνα", "/plumber/thessaloniki", "/plumber/toumpa", "/professionals", "/professionals/pricing",
  "/how-it-works", "/contact", "/register", "/register/professional", "/login", "/terms", "/privacy", "/cookies", "/reviews-policy", "/den-yparxei"];

test("Ξ1 no Greek on the English pages", async ({ page }) => {
  const names = await peopleNames();
  for (const path of PAGES) {
    await page.goto(`/en${path}`);
    expect(await greekOn(page, names), path).toEqual([]);
  }
});

test("Ξ2 «Athens» finds whoever «Αθήνα» finds", async ({ page }) => {
  const people = async (place: string) => {
    await page.goto(`/en/services?category=plumber&location=${encodeURIComponent(place)}`);
    return page.locator("main a[href*='/professional/']").evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")))].sort());
  };
  const inGreek = await people("Αθήνα");
  expect(inGreek.length).toBeGreaterThan(0);
  for (const typed of ["Athens", "athina", "Athens, Greece"]) expect(await people(typed), typed).toEqual(inGreek);
  expect(await people("Kavala")).toEqual(await people("Καβάλα"));
});

test("Ξ3 places in Latin letters on a profile", async ({ page }) => {
  const p = await pro("pro");
  await page.goto(`/en/professional/${p.slug}`);
  await expect(page.locator("main").getByText("Athens", { exact: true }).first()).toBeVisible();
  await page.context().clearCookies(); // the visit above asked for English from now on
  await page.goto(`/professional/${p.slug}`);
  await expect(page.locator("main").getByText("Αθήνα", { exact: true }).first()).toBeVisible();
});

test("Ξ4 the Greek legal text applies", async ({ page }) => {
  for (const path of ["/terms", "/privacy"]) {
    await page.goto(`/en${path}`);
    await page.getByRole("link", { name: "Greek text" }).click();
    await expect(page).toHaveURL(new RegExp(`(?<!/en)${path}$`));
    await expect(page.locator("html")).toHaveAttribute("lang", "el");
  }
});

/** What people wrote themselves stays as they wrote it */
async function ownWords(): Promise<string[]> {
  const [pros, services, customers, photos] = await Promise.all([
    must(root.from("professionals").select("bio, price_text")), must(root.from("professional_services").select("name_el, name_en")), must(root.from("customers").select("display_name")), must(root.from("portfolio_photos").select("caption"))]);
  const initials = [...(await must(root.from("professionals").select("first_name, last_name"))).map((p) => `${p.first_name} ${p.last_name}`), ...customers.map((c) => c.display_name ?? "")]
    .map((name) => name.split(" ").map((part: string) => part[0] ?? "").join("").toUpperCase().normalize("NFD").replace(/\p{M}/gu, ""));
  return [...initials, ...pros.flatMap((p) => [p.bio, p.price_text]), ...services.flatMap((x) => [x.name_en, x.name_el]), ...customers.map((c) => c.display_name), ...photos.map((x) => x.caption), ...(await peopleNames())]
    .filter((w): w is string => !!w).sort((a, b) => b.length - a.length);
}

test("Ξ5 no Greek behind the sign-in, in every state of a booking", async ({ as }) => {
  test.setTimeout(150_000);
  await cleanSlate();
  const [maria, nikos] = [await as("customer"), await as("pro")];
  const written = await ownWords();
  const states: [string, object][] = [["waits", {}], ["accepted", { status: "confirmed" }], ["the day after", { status: "confirmed", booking_date: day(-1) }],
    ["declined", { status: "declined" }], ["cancelled", { status: "cancelled", cancelled_by: "professional" }], ["done", { status: "completed", booking_date: day(-2) }], ["expired", { status: "expired" }]];
  const pages: string[] = [];
  for (const [i, [, extra]] of states.entries()) pages.push(`/bookings/${(await makeBooking("customer", "pro", { booking_date: day(3 + i), ...extra })).id}`);
  const mine = ["/my-bookings", "/profile", "/favorites", ...pages];
  const theirs = [...["overview", "profile", "bookings", "reviews", "availability", "areas", "services", "photos", "business", "referrals", "subscription"].map((t) => `/dashboard?tab=${t}`), ...pages];
  const read = async (page: Page, paths: string[], who: string) => {
    for (const path of paths) {
      await page.goto(`/en${path}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      expect.soft(await greekOn(page, written), `${who}: ${path} ${states[pages.indexOf(path)]?.[0] ?? ""}`).toEqual([]);
    }
  };
  await Promise.all([read(maria, mine, "customer"), read(nikos, theirs, "professional")]);
});

test("Ξ6 a booking by the hour on a computer, in English from both sides", async ({ as }) => {
  await cleanSlate();
  const { slug } = await pro("pro");
  const [maria, nikos] = [await as("customer"), await as("pro")];
  const written = await ownWords();
  const clean = async (page: Page, step: string) => expect.soft(await greekOn(page, written), step).toEqual([]);
  for (const page of [maria, nikos]) await page.setViewportSize({ width: 1280, height: 900 });

  await maria.goto(`/en/professional/${slug}`);
  await maria.getByRole("button", { name: "Book Online" }).first().click();
  const box = maria.getByRole("dialog");
  await clean(maria, "services");
  await box.getByRole("checkbox").first().check();
  await box.getByRole("button", { name: /Next/ }).click();
  await box.locator("input[type=date]").fill(day(4));
  await box.getByRole("button", { name: "12:00", exact: true }).click();
  await clean(maria, "date and time");
  await box.getByRole("button", { name: /Next/ }).click();
  await clean(maria, "confirm");
  await box.getByRole("button", { name: "Send the request" }).click();
  await expect(box.getByText("Request sent!")).toBeVisible();
  await expect(box.getByRole("heading", { name: "Booking", exact: true })).toBeVisible();
  await clean(maria, "sent");

  const [{ id }] = await must(root.from("bookings").select("id").eq("customer_id", await customerId("customer")));
  await nikos.goto(`/en/bookings/${id}`);
  await nikos.getByRole("button", { name: "I can't" }).click();
  await clean(nikos, "why not");
  await nikos.getByRole("button", { name: "Back, change nothing" }).click();
  await nikos.getByRole("button", { name: "I can do another time" }).click();
  await nikos.getByLabel("Day").fill(day(5));
  await clean(nikos, "another time");
  await nikos.getByRole("button", { name: "Send the proposal" }).click();
  await expect(nikos.getByRole("heading", { name: "You proposed another time" })).toBeVisible();
  await clean(nikos, "proposed");

  await maria.goto(`/en/bookings/${id}`);
  await expect(maria.getByRole("heading", { name: "Can you do another time?" })).toBeVisible();
  // Nobody else near: with a proposal waiting, that is no news
  await expect(maria.getByText("We found nobody else")).toHaveCount(0);
  await clean(maria, "the proposal");
  await maria.getByRole("button", { name: "Yes, that suits me" }).click();
  await expect(maria.getByRole("heading", { name: "The appointment is booked" })).toBeVisible();
  await clean(maria, "booked");
});

test("Ξ7 typing a place on the home page does not move the button under it", async ({ page }) => {
  for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto("/en");
    const search = page.locator("main").getByRole("button", { name: "Search", exact: true }).first();
    const before = (await search.boundingBox())!.y + await page.evaluate(() => scrollY);
    await page.locator("main [role=combobox]").nth(1).fill("Athe");
    await expect(page.getByRole("option").first()).toBeVisible();
    expect((await search.boundingBox())!.y + await page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
  }
});
