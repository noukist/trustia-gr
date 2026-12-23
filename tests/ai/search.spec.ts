// Search by meaning: the rules around the vectors, and the score a paid or open model has to beat.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { BUILT_IN_CATEGORIES } from "@/lib/categories";
import { documentOf, MAX_DOCUMENT } from "@/lib/ai/search/document";
import { byLetters, byMeaning, byWords, likeness, together, type Embedder, type Ranking } from "@/lib/ai/search/rank";
import { cells } from "./evaluation";

// services.csv: 111 made-up services, each with one request that means it without naming it
const rows = readFileSync(join(__dirname, "services.csv"), "utf8").trim().split("\n").slice(1).map((line) => {
  const [category, service, bio, review, request, set] = cells(line);
  return { category: BUILT_IN_CATEGORIES.find((c) => c.id === category)!.nameEl, service, bio, review, request, set };
});

/** first: right service on top. top5: among the first five. mrr: 1 for first place, ½ for second, ⅓ for third… */
function score(rank: (request: string, i: number) => Ranking, set: string) {
  const places = rows.flatMap((r, i) => (r.set === set ? [rank(r.request, i).indexOf(i)] : []));
  const share = (n: number) => `${n} (${Math.round((100 * n) / places.length)}%)`;
  return {
    questions: places.length, first: share(places.filter((p) => p === 0).length), top5: share(places.filter((p) => p >= 0 && p < 5).length),
    mrr: (places.reduce((n, p) => n + (p < 0 ? 0 : 1 / (p + 1)), 0) / places.length).toFixed(2),
  };
}

test("score of the free searches, and what belongs in the text", () => {
  expect(rows).toHaveLength(111);
  expect(new Set(rows.map((r) => r.service + r.category)).size).toBe(111);
  const texts: Record<string, string[]> = {
    "service":               rows.map((r) => documentOf({ category: r.category, service: r.service })),
    "service, bio":          rows.map((r) => documentOf({ category: r.category, service: r.service, about: r.bio })),
    "service, bio, review":  rows.map((r) => documentOf({ category: r.category, service: r.service, about: r.bio, reviews: [r.review] })),
  };
  const table: Record<string, ReturnType<typeof score>> = {};
  for (const [name, docs] of Object.entries(texts)) for (const set of ["practice", "exam"]) {
    table[`${set}: ${name} | words`]   = score((q) => byWords(q, docs), set);
    table[`${set}: ${name} | letters`] = score((q) => byLetters(q, docs), set);
    table[`${set}: ${name} | both`]    = score((q) => together(byWords(q, docs), byLetters(q, docs)), set);
  }
  console.table(table);
});

test("the text of a service carries no phone or email, and is never too long", () => {
  const text = documentOf({ category: "Υδραυλικός", service: "Διαρροές", about: "Πάρε με στο 6912345678 ή nikos@example.com. ".repeat(40) });
  expect(text).not.toMatch(/6912345678|nikos@/);
  expect(text.length).toBeLessThanOrEqual(MAX_DOCUMENT);
});

test("a stand-in model: closest first, and nothing for what has nothing to do with it", async () => {
  // Three invented directions of meaning: water, electricity, animals
  const known: Record<string, number[]> = { "στάζει η βρύση": [1, 0.1, 0], "διαρροές": [0.9, 0, 0.1], "πρίζες": [0.1, 1, 0], "σκύλοι": [0, 0, 1], "καλημέρα": [0.3, 0.3, 0.3] };
  const model: Embedder = { name: "stand-in", embed: async (texts) => texts.map((t) => known[t]) };
  const documents = await model.embed(["πρίζες", "διαρροές", "σκύλοι"], "document");
  const [drip, hello] = await model.embed(["στάζει η βρύση", "καλημέρα"], "query");
  expect(byMeaning(drip, documents, 0.8)).toEqual([1]);
  expect(byMeaning(hello, documents, 0.8)).toEqual([]);
  expect(byMeaning(drip, documents, 0)[0]).toBe(1);
  expect(() => likeness([1, 2], [1, 2, 3])).toThrow(); // half the texts from an old model must not pass quietly
});

test("joining: good in both beats best in one", () => {
  expect(together([1, 2, 3], [4, 2, 5])[0]).toBe(2);
  expect(together([], [])).toEqual([]);
  expect(byWords("", ["κάτι"])).toEqual([]);
});
