// =============================================================
// lib/review-facts.ts
// =============================================================
// The four one-tap questions of a review and their totals.
// The database counts them (review_facts, migration 085) and gives a
// total only from 3 answers up. Nobody but the person who answered can
// see a single answer.
// =============================================================

import type { Say } from "@/lib/say";

export type FactKey = "on_time" | "kept_price" | "left_clean" | "call_again";
/** true, false, or null when skipped */
export type Answers = Record<FactKey, boolean | null>;
export const NO_ANSWERS: Answers = { on_time: null, kept_price: null, left_clean: null, call_again: null };

export type ReviewFacts = Record<`${FactKey}_yes` | `${FactKey}_all`, number | null>;
/** For select(): the totals inside a row of professionals */
export const FACTS_EMBED = "review_facts(on_time_yes, on_time_all, kept_price_yes, kept_price_all, left_clean_yes, left_clean_all, call_again_yes, call_again_all)";

export const QUESTIONS: { key: FactKey; ask: (say: Say) => string; fact: (say: Say) => string }[] = [
  { key: "on_time",    ask: (say) => say("Ήταν στην ώρα που είπατε;", "On time, as agreed?"), fact: (say) => say("Στην ώρα", "On time") },
  { key: "kept_price", ask: (say) => say("Κράτησε την τιμή;", "Kept the price?"),             fact: (say) => say("Κράτησε την τιμή", "Kept the price") },
  { key: "left_clean", ask: (say) => say("Άφησε καθαρό τον χώρο;", "Left the place clean?"),  fact: (say) => say("Άφησε καθαρό τον χώρο", "Left the place clean") },
  { key: "call_again", ask: (say) => say("Θα καλούσες ξανά;", "Would you call again?"),       fact: (say) => say("Θα καλούσαν ξανά", "Would call again") },
];

export interface Fact { key: FactKey; label: string; yes: number; all: number }

/** Only the questions with enough answers, in the order of the review window */
export function factsOf(facts: ReviewFacts | null | undefined, say: Say): Fact[] {
  if (!facts) return [];
  return QUESTIONS.flatMap(({ key, fact }) => {
    const yes = facts[`${key}_yes`], all = facts[`${key}_all`];
    return yes === null || all === null ? [] : [{ key, label: fact(say), yes, all }];
  });
}

/** For a small card: the best one, if at least 8 out of 10 said yes. The profile shows all of them */
export function strongestFact(facts: ReviewFacts | null | undefined, say: Say): Fact | null {
  const good = factsOf(facts, say).filter((f) => f.yes / f.all >= 0.8);
  return good.sort((a, b) => b.yes / b.all - a.yes / a.all || b.all - a.all)[0] ?? null;
}
