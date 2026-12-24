// =============================================================
// Help: does the search find the right article?
// =============================================================
// Needs no copy and no site, only this:
//   npx playwright test -c playwright.copy.config.ts 12-help-search
// It prints the result, and what went wrong in the improving half.
// It also runs with the full check.
//
// tests/help/questions.json: [language, question, slug of the right article], or
// null where the right thing is to find nothing. The questions with an
// odd position are for improving the search, the even ones only for
// measuring it: do not change a word of an article because of those,
// or the number stops meaning anything.
//
// This is also the bar for a later AI: it must do better on the same
// questions to be worth its cost.
// =============================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ARTICLES } from "../../lib/help/articles";
import { TOKENS } from "../../lib/help/values";
import { searchHelp } from "../../lib/help/search";

const questions = JSON.parse(readFileSync(join(process.cwd(), "tests/help/questions.json"), "utf8")) as [string, string, string | null][];
/** Fewer than this in the measuring half fails the test */
const WANTED = { first: 0.7, three: 0.85, nothing: 0.75 };

test("Β1 the articles are in order", () => {
  expect(new Set(ARTICLES.map((a) => a.slug)).size, "no slug twice").toBe(ARTICLES.length);
  for (const a of ARTICLES) {
    const everything = JSON.stringify(a);
    for (const [, token] of everything.matchAll(/\{(\w+)\}/g)) expect(TOKENS, `number in ${a.slug}`).toContain(token);
    expect(everything, `${a.slug}: prices come from the price page`).not.toMatch(/€|\d\s?ευρώ/);
  }
  expect(questions).toHaveLength(110);
  for (const [, question, slug] of questions) if (slug) expect(ARTICLES.map((a) => a.slug), question).toContain(slug);
});

test("Β2 the search finds the right article for 110 questions", () => {
  for (const [name, half] of [["improving", 0], ["measuring", 1]] as const) {
    const mine = questions.filter((_, i) => i % 2 === half);
    let first = 0, three = 0, nothing = 0;
    const wrong: string[] = [];
    for (const [locale, question, slug] of mine) {
      const hits = searchHelp(question, locale, 3).map((h) => h.slug);
      if (hits[0] === (slug ?? undefined)) { if (slug) first++; else nothing++; }
      else wrong.push(`  ${question} → ${hits.join(", ") || "nothing"}, should be ${slug ?? "nothing"}`);
      if (slug && hits.includes(slug)) three++;
    }
    const answerable = mine.filter((q) => q[2]).length, none = mine.length - answerable;
    console.log(`${name}: right one first ${first}/${answerable}, among three ${three}/${answerable}, rightly nothing ${nothing}/${none}`);
    if (name === "improving") { console.log(wrong.join("\n")); continue; }
    expect(first / answerable, "right one first").toBeGreaterThanOrEqual(WANTED.first);
    expect(three / answerable, "among the first three").toBeGreaterThanOrEqual(WANTED.three);
    expect(nothing / none, "rightly nothing").toBeGreaterThanOrEqual(WANTED.nothing);
  }
});

test("Β6 a question in the other language finds its article too", () => {
  expect(searchHelp("πώς ακυρώνω το ραντεβού", "en", 1)[0]?.slug, "Greek on the English page").toBe("change-or-cancel");
  expect(searchHelp("forgot my password", "el", 1)[0]?.slug, "English on the Greek page").toBe("sign-in");
});
