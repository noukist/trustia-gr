// The exam. Prints the score of the free word rules, which a paid model has to beat.
import { test, expect } from "@playwright/test";
import { BUILT_IN_CATEGORIES } from "@/lib/categories";
import { triage } from "@/lib/ai/triage/triage";
import { mark, readQuestions, score } from "./evaluation";

const questions = readQuestions();

test("every question of the exam is well formed", () => {
  const ids = new Set(BUILT_IN_CATEGORIES.map((c) => c.id));
  for (const q of questions) {
    for (const answer of [q.expected, ...q.alsoOk])
      expect(ids.has(answer) || answer === "nothing" || answer.startsWith("danger:"), `${q.request}: ${answer}`).toBe(true);
    expect(["practice", "exam"], q.request).toContain(q.set);
  }
  expect(new Set(questions.map((q) => q.request)).size).toBe(questions.length);
});

test("score of the free word rules", async () => {
  const rows: Parameters<typeof score>[0] = [];
  for (const q of questions)
    rows.push({ q, answer: (await triage(q.request, { categories: BUILT_IN_CATEGORIES, model: null, takeCall: async () => "off" })).answer });

  console.table(score(rows));
  if (process.env.SHOW_MISTAKES) // only of the practice set, see evaluation.ts
    for (const { q, answer } of rows) if (q.set === "practice" && !mark(q, answer).first) console.log(`${q.expected.padEnd(20)} ${JSON.stringify(answer)}  ${q.request}`);

  // An ordinary request must never frighten anybody, and the named dangers must all be caught by the rules
  const isDanger = (r: (typeof rows)[number]) => r.answer.kind === "danger";
  expect(rows.filter((r) => isDanger(r) && !r.q.expected.startsWith("danger:")).map((r) => r.q.request)).toEqual([]);
  expect(rows.filter((r) => /^danger:(gas|electric|lift|fire)$/.test(r.q.expected) && !mark(r.q, r.answer).first).map((r) => r.q.request)).toEqual([]);
});
