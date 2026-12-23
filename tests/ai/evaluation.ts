// =============================================================
// tests/ai/evaluation.ts: the exam paper and how it is marked
// =============================================================
// requests.csv: request, expected, also_ok, kind, set
//   expected  a service id, "danger:gas" (or fire…), or "nothing"
//   also_ok   other answers that a reasonable person would accept, with |
//   kind      plain, hard (says no trade by name), greeklish, danger, trick…
//   set       practice: look at the mistakes and improve
//             exam:     only read the score. Whoever studies the exam
//                       questions learns the answers and not the subject.
// =============================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TriageAnswer } from "@/lib/ai/triage/types";

export interface Question { request: string; expected: string; alsoOk: string[]; kind: string; set: string }

/** The cells of one line of a CSV file: quotes, doubled quotes and commas inside them */
export const cells = (line: string) =>
  [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replaceAll('""', '"'));

export function readQuestions(): Question[] {
  const text = readFileSync(join(__dirname, "requests.csv"), "utf8");
  return text.trim().split("\n").slice(1).map((line) => {
    const [request, expected, alsoOk, kind, set] = cells(line);
    return { request, expected, alsoOk: alsoOk ? alsoOk.split("|") : [], kind, set };
  });
}

/** first: the best guess is right. listed: the right one is among those shown. */
export function mark(q: Question, answer: TriageAnswer): { first: boolean; listed: boolean } {
  const given = answer.kind === "services" ? answer.categoryIds : [answer.kind === "danger" ? `danger:${answer.danger}` : "nothing"];
  const right = [q.expected, ...q.alsoOk];
  return { first: right.includes(given[0]), listed: given.some((g) => right.includes(g)) };
}

export function score(rows: { q: Question; answer: TriageAnswer }[]) {
  const table: Record<string, { questions: number; first: string; listed: string }> = {};
  const add = (name: string, some: typeof rows) => {
    const marks = some.map((r) => mark(r.q, r.answer));
    const share = (n: number) => `${n} (${Math.round((100 * n) / some.length)}%)`;
    table[name] = { questions: some.length, first: share(marks.filter((m) => m.first).length), listed: share(marks.filter((m) => m.listed).length) };
  };
  for (const kind of [...new Set(rows.map((r) => r.q.kind))]) add(kind, rows.filter((r) => r.q.kind === kind));
  add("ALL practice", rows.filter((r) => r.q.set === "practice"));
  add("ALL exam", rows.filter((r) => r.q.set === "exam"));
  return table;
}
