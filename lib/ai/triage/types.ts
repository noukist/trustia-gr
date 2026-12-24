// =============================================================
// lib/ai/triage/types.ts
// =============================================================
// Request triage: a customer writes what happened in their own words
// ("τρέχει νερό κάτω από τον νεροχύτη") and gets the service that
// fits (Υδραυλικός). This file holds the shapes all parts share.
//
//   customer's words
//     → guard.ts   cleans them, hides phones and emails
//     → danger.ts  gas, fire…: safety advice at once, no model
//     → model.ts   the model, only if there is one and a slot is free
//     → guard.ts   checks the model's answer
//     → rules.ts   free word rules, whenever the model gave nothing usable
//   triage.ts runs them in this order.
// =============================================================

/** What the triage knows about a service */
export interface TriageCategory {
  id:     string;
  nameEl: string;
  nameEn: string;
}

export const DANGERS = ["gas", "fire", "electric", "lift", "general"] as const;
export type Danger = (typeof DANGERS)[number];

/** Who gave the answer. The site says so when it was a model (AI Act, article 50). */
export type Source = "rules" | "model";

/**
 * Only ids and fixed words, never a sentence written by the model:
 * whatever somebody tricks it into writing, the site cannot show it.
 */
export type TriageAnswer =
  | { kind: "services"; categoryIds: string[]; source: Source }
  | { kind: "danger"; danger: Danger; categoryIds: string[]; source: Source }
  | { kind: "nothing"; source: Source };

/** One step of the way to the answer, shown in the admin panel */
export interface TriageStep {
  step: "input" | "danger" | "limit" | "model" | "check" | "rules";
  note: string;
}

export interface TriageResult {
  answer: TriageAnswer;
  steps:  TriageStep[];
}

/** At most this many services are suggested */
export const MAX_SUGGESTIONS = 3;
