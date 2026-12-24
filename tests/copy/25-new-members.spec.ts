// =============================================================
// tests/copy/25-new-members.spec.ts: a place for who has just joined
// =============================================================
// Lists are ordered by reviews. Every fifth place belongs to a new
// member (lib/new-members.ts), otherwise nobody would ever see them.
// =============================================================

import { isNewMember, newSince, withNewMembers } from "../../lib/new-members";
import { root, must, test, expect } from "./lib";
import type { Page } from "@playwright/test";

const now = new Date().toISOString(), old = "2020-01-01T00:00:00Z";
const known = (n: number) => ({ id: `known ${n}`, review_count: 100 - n, created_at: old });
const fresh = (id: string, distanceKm: number | null = null) => ({ id, review_count: 0, created_at: now, distanceKm });
const ids = (list: { id: string }[]) => list.map((p) => p.id);

test("Χ70 every fifth place is for a new member, the nearest first", () => {
  const nine = Array.from({ length: 9 }, (_, i) => known(i + 1));
  const list = ids(withNewMembers([...nine, fresh("far", 30), fresh("near", 2), fresh("unknown")], 5));
  expect([list[4], list[9], list[11]]).toEqual(["near", "far", "unknown"]);
  expect(list.filter((id) => id.startsWith("known"))).toEqual(ids(nine)); // the others keep their order
  expect(new Set(list).size).toBe(12);

  // Few known people: the new ones follow at once. Switched off: nothing moves
  expect(ids(withNewMembers([known(1), fresh("a", 1), fresh("b", 2)], 5))).toEqual(["known 1", "a", "b"]);
  expect(ids(withNewMembers([...nine, fresh("near", 2)], 0)).at(-1)).toBe("near");

  // Six months later without a review, or with one review, a member is no longer new
  const late = { ...fresh("late"), created_at: new Date(newSince().getTime() - 1000).toISOString() };
  expect(isNewMember(late.created_at)).toBe(false);
  expect(ids(withNewMembers([...nine, late, { ...fresh("one review"), review_count: 1 }], 5)).slice(-2)).toEqual(["late", "one review"]);
});

const NAME = "Θεσούλας";
const remove = () => root.from("professionals").delete().eq("last_name", NAME);

test.describe("in the pages", () => {
  test.beforeAll(async () => {
    await remove();
    const person = (first_name: string, rest: object) => ({
      first_name, last_name: NAME, phone: "2100000098", email: `place-${crypto.randomUUID()}@trustia.test`,
      category_id: "pools", tier: "specialists", status: "active", profile_complete: true,
      city: "Καβάλα", lat: 40.94, lng: 24.41, rating: 0, review_count: 0, created_at: old, ...rest,
    });
    await must(root.from("professionals").insert([
      ...Array.from({ length: 26 }, (_, i) => person(`Γνωστός${i + 1}`, { rating: 5, review_count: 100 - i })),
      person("Νέος", { created_at: now }),
      person("Διακοπές", { created_at: now, vacation_start: "2020-01-01", vacation_end: "2090-01-01" }),
    ]).select("id"));
  });
  test.afterAll(async () => { await remove(); });

  const names = async (page: Page, path: string) => {
    await page.goto(path);
    const cards = page.locator(".plate-name a", { hasText: NAME });
    await expect(cards.first()).toBeVisible();
    return (await cards.allInnerTexts()).map((name) => name.split(" ")[0]);
  };
  const SEARCH = `/services?category=pools&location=${encodeURIComponent("Καβάλα")}&lat=40.94&lng=24.41`;

  test("Χ71 the first page of the search and of the area shows the new member", async ({ page }) => {
    for (const path of [SEARCH, "/pools/kavala"]) {
      const shown = await names(page, path);
      expect(shown, path).toHaveLength(path === SEARCH ? 12 : 24);
      expect(shown[4], path).toBe("Νέος");
      expect(shown.slice(0, 4), path).toEqual(["Γνωστός1", "Γνωστός2", "Γνωστός3", "Γνωστός4"]);
      expect(shown, path).not.toContain("Διακοπές");
    }
    // Whoever asks for the best rated gets them
    expect(await names(page, `${SEARCH}&sort=rating`)).not.toContain("Νέος");
  });

  test("Χ72 nobody in Drama: the nearest are offered, also those without reviews", async ({ page }) => {
    await must(root.from("professionals").update({ lat: 41.1, lng: 24.2 }).eq("last_name", NAME).eq("first_name", "Νέος").select("id"));
    expect((await names(page, `/services?category=pools&location=${encodeURIComponent("Δράμα")}&lat=41.15&lng=24.15&distance=1`))[0]).toBe("Νέος");
  });
});
