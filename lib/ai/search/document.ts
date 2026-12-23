// =============================================================
// lib/ai/search/document.ts
// =============================================================
// Search by meaning (RAG), step 1: what a professional says about
// themselves, as the texts that will become vectors.
//
// One text per service, not one per profile. A plumber who does ten
// things would otherwise get one vector in the middle of all ten,
// close to none of them.
//
// NEVER in a text: name, phone, email, price, place, calendar. The
// first three have no business leaving the database. The rest change
// all the time and are exact facts, so the database answers them with
// a normal question, after the search by meaning.
// =============================================================

import { hidePersonal } from "@/lib/ai/triage/guard";

export interface ServiceText {
  category: string;   // name of the service category, "Υδραυλικός"
  service:  string;   // "Εντοπισμός διαρροής"
  /** From the profile, in the professional's own words */
  about?:   string | null;
  /** Reviews of customers. They raise the score (tests/ai/search.spec.ts), but anyone can write anything in them. Not decided yet. */
  reviews?: string[];
}

/** A vector of a very long text says little about each part of it */
export const MAX_DOCUMENT = 600;

export function documentOf({ category, service, about, reviews = [] }: ServiceText): string {
  const text = [category, service, about, ...reviews].filter(Boolean).join(". ").replace(/\s+/g, " ").replace(/\.\.+/g, ".");
  return hidePersonal(text).slice(0, MAX_DOCUMENT);
}
