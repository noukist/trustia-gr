// =============================================================
// lib/ai/triage/guard.ts
// =============================================================
// GUARDRAILS around the model: what may go in, what may come out.
// Nothing here trusts the customer's text or the model's answer.
// =============================================================

import { DANGERS, MAX_SUGGESTIONS, type Danger, type TriageCategory } from "@/lib/ai/triage/types";

/** Longer texts are refused: a request fits here, and every letter to a model costs */
export const MAX_LETTERS = 300;
const MIN_LETTERS = 3;

// ── In ────────────────────────────────────────────────────────

/** The text ready to use, or null when there is nothing to work with. Works for any value a request may carry. */
export function cleanRequest(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_LETTERS) return null;
  // Control characters and invisible marks can hide instructions from a person who reads the text
  const text = raw.normalize("NFC").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim();
  return (text.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS ? text : null;
}

/**
 * Phones, emails, links and long numbers leave the text before it goes to a
 * model: it does not need them to find a trade. Names and streets cannot be
 * recognised safely by a pattern, so the form also asks people not to write them.
 */
export function hidePersonal(text: string): string {
  return text
    .replace(/\S+@\S+/g, "[email]")
    .replace(/(https?:\/\/|www\.)\S+/gi, "[link]")
    .replace(/\+?\d(?:[\s().-]*\d){5,}/g, "[number]");
}

// ── Out ───────────────────────────────────────────────────────

export type CheckedAnswer =
  | { kind: "services"; categoryIds: string[] }
  | { kind: "danger"; danger: Danger; categoryIds: string[] }
  | { kind: "nothing" };

/**
 * The model's answer, or null when it cannot be used. Asking for JSON of a
 * certain shape makes a wrong answer rare; this makes it harmless.
 * Only services that exist right now pass, so an invented one never shows.
 */
export function checkAnswer(raw: string, categories: TriageCategory[]): CheckedAnswer | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (typeof value !== "object" || value === null) return null;
  const { outcome, services, danger } = value as Record<string, unknown>;

  const known = new Set(categories.map((c) => c.id));
  const categoryIds = [...new Set(Array.isArray(services) ? services : [])]
    .filter((id): id is string => typeof id === "string" && known.has(id))
    .slice(0, MAX_SUGGESTIONS);

  if (outcome === "nothing") return { kind: "nothing" };
  if (outcome === "danger")
    return { kind: "danger", danger: DANGERS.includes(danger as Danger) ? (danger as Danger) : "general", categoryIds };
  if (outcome === "services" && categoryIds.length) return { kind: "services", categoryIds };
  return null;
}
