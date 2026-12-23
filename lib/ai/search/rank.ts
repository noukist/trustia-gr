// =============================================================
// lib/ai/search/rank.ts
// =============================================================
// Search by meaning (RAG), step 2: which texts are closest to what the
// customer wrote. Three ways to rank, and one that joins them:
//
//   byWords     counts common words. Free. Blind to "βρύση" / "μπαταρία"
//   byLetters   counts common groups of 3 letters. Free. Forgives endings
//   byMeaning   compares vectors. Needs an embedding model: NOT CONNECTED
//   together    joins rankings by place, so their scores need not agree
//
// Everything here is arithmetic on texts. Nothing calls a service.
// =============================================================

import { key } from "@/lib/ai/triage/text";

/** Positions in the list of documents, best first. Documents with nothing in common are left out. */
export type Ranking = number[];

/** A model that turns texts into vectors. Some models want to know which side a text is on. */
export interface Embedder {
  name: string;
  embed(texts: string[], side: "query" | "document"): Promise<number[][]>;
}

const best = (scores: number[]): Ranking =>
  scores.map((score, i) => ({ score, i })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.i);

/** Words that say nothing about the job, by their sound */
const EMPTY = new Set(key("ο η το οι τα του της των τον την τους τις στο στη στην στον στα στους στις με σε από για και να θα που μου σου μας σας ένα μια έναν ενώ όταν δεν μη μην είναι έχω έχει έχουμε θέλω θέλουμε χωρίς κάθε κάποιον πριν μετά αλλά").trim().split(" "));

/** Greek endings change ("διαρροή", "διαρροές"): the first 5 letters of the sound stand for the word */
const stems = (text: string) => key(text).trim().split(" ").filter((w) => w && !EMPTY.has(w)).map((w) => w.slice(0, 5));

function letters(text: string): string[] {
  return key(text).trim().split(" ").filter((w) => !EMPTY.has(w)).flatMap((w) => {
    const padded = ` ${w} `;
    return Array.from({ length: Math.max(padded.length - 2, 0) }, (_, i) => padded.slice(i, i + 3));
  });
}

/** BM25: a rare word counts more than a common one, a long text gets no advantage */
function bm25(pieces: (text: string) => string[], query: string, documents: string[]): Ranking {
  const docs = documents.map(pieces);
  const average = docs.reduce((n, d) => n + d.length, 0) / Math.max(docs.length, 1);
  const scores = docs.map(() => 0);
  for (const piece of new Set(pieces(query))) {
    const counts = docs.map((d) => d.filter((p) => p === piece).length);
    const having = counts.filter((n) => n > 0).length;
    const rare = Math.log(1 + (docs.length - having + 0.5) / (having + 0.5));
    counts.forEach((n, i) => { scores[i] += (rare * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * docs[i].length) / average)); });
  }
  return best(scores);
}

export const byWords   = (query: string, documents: string[]): Ranking => bm25(stems, query, documents);
export const byLetters = (query: string, documents: string[]): Ranking => bm25(letters, query, documents);

/** 1: same direction, so same meaning. 0: nothing in common. */
export function likeness(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) throw new Error("Vectors of two different models cannot be compared");
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

/**
 * least: how close a text must be to be shown at all. Vectors always have
 * a "closest" text, even for "καλημέρα"; without a limit the search
 * would answer everything. The right number depends on the model: measure it.
 */
export function byMeaning(query: number[], documents: number[][], least: number): Ranking {
  return best(documents.map((d) => { const l = likeness(query, d); return l >= least ? l : 0; }));
}

/** Reciprocal rank fusion: first place gives 1/61, second 1/62… Good in two rankings beats best in one. */
export function together(...rankings: Ranking[]): Ranking {
  const points = new Map<number, number>();
  for (const ranking of rankings) ranking.forEach((doc, place) => points.set(doc, (points.get(doc) ?? 0) + 1 / (61 + place)));
  return [...points].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([doc]) => doc);
}
