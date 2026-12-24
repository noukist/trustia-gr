// =============================================================
// tests/copy/12-english.spec.ts
// =============================================================
// For people who live in Greece and do not read Greek:
//   Ξ1  no Greek text on the English pages (names of people excepted)
//   Ξ2  a place typed in English finds the same people as in Greek
//   Ξ3  places are shown in Latin letters, also in the dashboard
//   Ξ4  the English legal pages say that the Greek text applies
// =============================================================

import { test, expect, pro, must, root } from "./lib";
import type { Page } from "@playwright/test";

/** Text, labels and head of the page that still hold Greek letters. lang="el" marks what is Greek on purpose. */
async function greekOn(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate((names) => {
    const greek = /[\u0370-\u03ff\u1f00-\u1fff]/;
    const found: string[] = [];
    const look = (text: string | null) => {
      let rest = text ?? "";
      for (const name of names) rest = rest.replaceAll(name, "");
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

// /cookies joins the list when its English text is in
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
