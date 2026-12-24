// =============================================================
// lib/help/search.ts: finds the help article that answers a question
// =============================================================
// Runs in the visitor's browser: no server, no cost, and what somebody
// types is sent nowhere. No AI either: it compares words.
//
//   1. Every word becomes how it SOUNDS, in Latin letters. So «κριτική»,
//      «κριτικη» and "kritiki" are the same word, and so are «ακύρωση»
//      and the misspelt «ακίροση».
//   2. Two words match when they begin alike (ακυρώνω, ακύρωση), or when
//      they are long and differ in one letter.
//   3. A word counts more if few articles have it, and more in the title
//      than in the text.
//
// tests/help/ holds 110 questions with the right article, and says how
// often this finds it. Run them after every change here or in articles.ts.
// =============================================================

import { ARTICLES, bodyText, inLocale } from "@/lib/help/articles";

// ── 1. How a word sounds ──────────────────────────────────────
const GREEK: [RegExp, string][] = [
  [/ου/g, "u"], [/αι/g, "e"], [/ει|οι|υι/g, "i"], [/αυ/g, "av"], [/ευ/g, "ev"],
  [/μπ/g, "b"], [/ντ/g, "d"], [/γκ|γγ/g, "g"], [/θ/g, "8"], [/ψ/g, "ps"], [/ξ/g, "ks"],
];
const LETTERS: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n",
  ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "i", φ: "f", χ: "x", ω: "o",
};
// Greek written with Latin letters
const GREEKLISH: [RegExp, string][] = [
  [/ou/g, "u"], [/ai/g, "e"], [/ei|oi/g, "i"], [/au/g, "av"], [/eu/g, "ev"], [/mp/g, "b"], [/nt/g, "d"], [/gk|gg/g, "g"],
  [/th/g, "8"], [/ch/g, "x"], [/ph/g, "f"], [/b/g, "v"], [/c/g, "k"], [/w/g, "o"], [/h|y/g, "i"],
];

function sound(word: string, greek: boolean): string {
  let w = word;
  if (/[α-ω]/.test(w)) {
    for (const [from, to] of GREEK) w = w.replace(from, to);
    w = [...w].map((c) => LETTERS[c] ?? c).join("");
  } else if (greek) {
    for (const [from, to] of GREEKLISH) w = w.replace(from, to);
  }
  return w.replace(/([a-z])\1/g, "$1"); // λλ sounds like λ
}

const IGNORED = new Set((
  "και να το τα τη την τον του της των οι ο η σε με μου σου μας σας για που πως πώς τι θα δεν μην απο στο στη στην στον στα στις στους ενα μια ειναι εχω εχει αν ή ως "
  + "γιατι οταν ποτε πού αυτο κανω κανει μπορω θελω γινεται υπαρχει ειμαι εγω τωρα ακομα "
  + "a an the to of in on at my your i you it is are do does can how what why when where and or for with be me we was not am if there this that have has will").split(" ")
  .map((w) => sound(plain(w), true)));

function plain(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ς/g, "σ");
}

export function words(text: string, locale: string): string[] {
  const greek = locale !== "en";
  const all = plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];
  // Ignored by sound too: "den" is «δεν»
  const kept = all.filter((w) => w.length > 1 && !IGNORED.has(sound(w, true)));
  return [...new Set(kept.map((w) => sound(w, greek)))];
}

// ── 2. Are these the same word? 0 to 1 ────────────────────────
function alike(a: string, b: string): number {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length), shortest = Math.min(a.length, b.length);
  if (shortest < 3) return 0;
  let same = 0;
  while (same < shortest && a[same] === b[same]) same++;
  if (same >= 3 && same / longest >= 0.6 && (same >= 4 || longest <= 4)) return 0.5 + (same / longest) * 0.4;
  return shortest >= 5 && longest - shortest <= 1 && oneLetterApart(a, b, same) ? 0.7 : 0;
}

/** `same`: how many letters are equal from the beginning */
function oneLetterApart(a: string, b: string, same: number): boolean {
  const restA = a.slice(same), restB = b.slice(same);
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1)
    || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2)); // two letters swapped
}

// ── 3. The search ─────────────────────────────────────────────
const WEIGHTS = { title: 1, words: 0.9, short: 0.5, body: 0.3 };
type Index = { slug: string; fields: [number, string[]][] }[];
const indexes = new Map<string, Index>();

function indexOf(locale: string): Index {
  const key = locale === "en" ? "en" : "el";
  if (!indexes.has(key)) indexes.set(key, ARTICLES.map((a) => ({
    slug: a.slug,
    fields: [
      [WEIGHTS.title, words(inLocale(a.title, key), key)], [WEIGHTS.words, words(inLocale(a.words, key), key)],
      [WEIGHTS.short, words(inLocale(a.short, key), key)], [WEIGHTS.body,  words(bodyText(a, key), key)],
    ],
  })));
  return indexes.get(key)!;
}

export interface Hit { slug: string; score: number }

/**
 * Best first. Empty when nothing answers the question well enough.
 * People ask in their own language, whatever the page is in: Greek letters
 * are looked up in the Greek texts, and Latin ones that find nothing as
 * Greeklish are tried as English.
 */
export function searchHelp(question: string, locale: string, limit = 5): Hit[] {
  if (/\p{Script=Greek}/u.test(question)) return searchIn(question, "el", limit);
  const hits = searchIn(question, locale, limit);
  return hits.length ? hits : searchIn(question, locale === "en" ? "el" : "en", limit);
}

function searchIn(question: string, locale: string, limit: number): Hit[] {
  const asked = words(question.slice(0, 500), locale).slice(0, 30);
  if (!asked.length) return [];
  const index = indexOf(locale);

  const scores = index.map(() => 0);
  let possible = 0;
  for (const word of asked) {
    const found = index.map(({ fields }) => {
      let best = 0;
      for (const [weight, list] of fields)
        if (weight > best) for (const w of list) best = Math.max(best, weight * alike(word, w));
      return best;
    });
    const having = found.filter((f) => f > 0.25).length;
    // A word nobody has says little: people add details («ποτέ», «ένας»)
    const rare = having ? Math.log(1 + index.length / having) : 1.2;
    possible += rare;
    found.forEach((f, i) => { scores[i] += f * rare; });
  }

  return index.map(({ slug }, i) => ({ slug, score: scores[i] / possible }))
    .sort((a, b) => b.score - a.score)
    .filter((hit, _, all) => hit.score >= MIN_SCORE && hit.score >= all[0].score * 0.45)
    .slice(0, limit);
}
/** Below this, it is better to say that we found nothing */
const MIN_SCORE = 0.2;
