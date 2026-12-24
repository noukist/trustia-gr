// =============================================================
// tests/copy/13-search-words.spec.ts
// =============================================================
// Αναζήτηση όπως γράφει ο κόσμος. The lists tests/search/*.csv hold what
// people type and what they mean. A new word for a service goes in
// lib/search-words.ts, and a search that failed goes in the list.
//
// "practice" and "exam" were written together with the rules; "fresh" was
// written afterwards, and its few known misses are allowed for below.
// =============================================================

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CATEGORIES } from "../../lib/constants";
import { areasOfPlace } from "../../lib/areas";
import { isSamePlace } from "../../lib/places";
import { findServices } from "../../lib/search-words";
import { pro } from "./lib";

const list = (file: string) => readFileSync(`tests/search/${file}.csv`, "utf8").trim().split("\n").slice(1).map((line) => {
  const [typed, expected, , set] = line.split(",");
  return { typed, expected, set };
});

test("Ω1 η λίστα με τις υπηρεσίες: greeklish, χωρίς τόνους, με λάθη", () => {
  const missed: string[] = [], wrong: string[] = [];
  for (const { typed, expected, set } of list("services")) {
    const { ids, sure } = findServices(typed, CATEGORIES);
    const right = expected.split("|");
    const ok = expected === "nothing" ? ids.length === 0 : ids.length <= 2 && ids.some((id) => right.includes(id));
    if (!ok) missed.push(`${set}: ${typed}`);
    // The one thing that must never happen: another trade, shown as certain
    if (sure && !right.includes(ids[0])) wrong.push(`${typed} → ${ids[0]}`);
  }
  expect(wrong).toEqual([]);
  expect(missed.filter((m) => !m.startsWith("fresh"))).toEqual([]);
  expect(missed.length, missed.join(", ")).toBeLessThanOrEqual(4);
});

test("Ω1β πάτωμα και δάπεδο βρίσκουν και τα ξύλινα και τα πλακάκια, το παρκέ μόνο τα ξύλινα", () => {
  const ids = (typed: string) => findServices(typed, CATEGORIES).ids.sort();
  for (const typed of ["πάτωμα", "πατώματα", "δάπεδο", "patoma", "dapeda", "flooring"]) expect(ids(typed), typed).toEqual(["flooring", "tiles-marble"]);
  for (const typed of ["παρκέ", "laminate", "ξύλινο πάτωμα"]) expect(ids(typed), typed).toEqual(["flooring"]);
  expect(ids("πλακάκια δαπέδου")).toEqual(["tiles-marble"]);
  for (const typed of ["λέβητας", "kaustiras"]) expect(ids(typed), typed).toEqual(["boiler-service", "heating"]);
  expect(ids("εγκατάσταση φυσικού αερίου")).toEqual(["heating"]);
});

test("Ω2 η λίστα με τις περιοχές", () => {
  const areas = (name: string) => areasOfPlace({ name, lat: null, lng: null }).join();
  const missed = list("places").filter(({ typed, expected }) => {
    if (expected === "nothing") return areas(typed) !== "";
    if (expected.startsWith("#")) return areas(typed) !== expected.slice(1);
    return !isSamePlace(expected, typed) && !(areas(expected) !== "" && areas(typed) === areas(expected));
  }).map((row) => row.typed);
  expect(missed).toEqual([]);
  // Different places with names that look alike
  for (const [a, b] of [["Σάμος", "Σάμη"], ["Κόρινθος", "Κορινός"], ["Πάρος", "Πάργα"], ["Καλαμάτα", "Καλαμίτσα"]]) expect(isSamePlace(a, b), `${a} ${b}`).toBe(false);
});

test("Ω3 η αρχική βρίσκει τον υδραυλικό από το «ydravlikos»", async ({ page }) => {
  await page.goto("/");
  const field = page.getByRole("combobox").first();
  await field.fill("ydravlikos");
  await expect(page.getByRole("option")).toHaveText([/Υδραυλικός/]);
  await field.press("Enter");
  await expect(field).toHaveValue("Υδραυλικός");
});

test("Ω4 το πεδίο των φίλτρων: βέβαιο ταίριασμα δείχνει ανθρώπους, αμφίβολο μόνο ρωτά", async ({ page }) => {
  const card = page.locator(`a[href*="${(await pro("pro")).slug}"]`).first();
  await page.goto("/services?q=ydraulikos&location=athina");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Υδραυλικός");
  await expect(card).toBeVisible();

  await page.goto(`/services?q=${encodeURIComponent("υδρουλικός")}&location=${encodeURIComponent("Αθήνα")}`);
  await expect(page.getByText("Μήπως εννοείς:")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.locator("#content").getByRole("link", { name: "Υδραυλικός", exact: true }).first().click();
  await expect(page).toHaveURL(/category=plumber/);
  await expect(card).toBeVisible();
});
