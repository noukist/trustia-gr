// =============================================================
// lib/ai/triage/triage.ts
// =============================================================
// From the customer's words to the answer. One model call at most and
// a fixed order written in code: this is a WORKFLOW, not an agent. An
// agent would choose its own next step, which nobody needs here.
//
// Every way the model can fail ends at the free word rules.
// =============================================================

import type { TriageCategory, TriageResult, TriageStep } from "@/lib/ai/triage/types";
import type { TriageModel } from "@/lib/ai/triage/model";
import { checkAnswer, cleanRequest, hidePersonal } from "@/lib/ai/triage/guard";
import { findDanger } from "@/lib/ai/triage/danger";
import { matchByWords } from "@/lib/ai/triage/rules";
import { answerSchema, systemPrompt, userMessage } from "@/lib/ai/triage/prompt";

/** A customer at a search field does not wait longer than this */
export const MODEL_TIMEOUT_MS = 6000;

export interface TriageTools {
  categories: TriageCategory[];
  /** null: no model is connected */
  model:      TriageModel | null;
  /** Asks for one paid call. "ok" or the reason why not */
  takeCall:   () => Promise<string>;
  timeoutMs?: number;
}

export async function triage(raw: unknown, { categories, model, takeCall, timeoutMs = MODEL_TIMEOUT_MS }: TriageTools): Promise<TriageResult> {
  const steps: TriageStep[] = [];
  const log = (step: TriageStep["step"], note: string) => { steps.push({ step, note }); };
  const exists = (id: string) => categories.some((c) => c.id === id);

  // 1. Is there anything to work with?
  const text = cleanRequest(raw);
  if (!text) {
    log("input", "κενό ή πολύ μεγάλο");
    return { answer: { kind: "nothing", source: "rules" }, steps };
  }
  log("input", "εντάξει");

  // 2. Danger: fixed rules, before anything that can fail or cost
  const danger = findDanger(text);
  if (danger) {
    log("danger", `βρέθηκε (${danger.danger})`);
    return { answer: { kind: "danger", danger: danger.danger, categoryIds: [danger.categoryId].filter(exists), source: "rules" }, steps };
  }
  log("danger", "δεν βρέθηκε");

  // 3. The model, if there is one and a call is free
  if (!model) log("model", "δεν είναι συνδεδεμένο");
  else {
    const slot = await takeCall().catch(() => "error"); // the counter does not answer: no call
    log("limit", slot === "ok" ? "υπάρχει διαθέσιμη κλήση" : `δεν έγινε κλήση (${slot})`);
    if (slot === "ok") {
      const answer = await askModel(model, hidePersonal(text), categories, timeoutMs, log);
      if (answer) return { answer: { ...answer, source: "model" }, steps };
    }
  }

  // 4. The free rules
  const categoryIds = matchByWords(text, categories);
  log("rules", categoryIds.join(", ") || "καμία γνωστή λέξη");
  return { answer: categoryIds.length ? { kind: "services", categoryIds, source: "rules" } : { kind: "nothing", source: "rules" }, steps };
}

/** The checked answer of the model, or null for every kind of failure */
async function askModel(model: TriageModel, text: string, categories: TriageCategory[], timeoutMs: number, log: (step: TriageStep["step"], note: string) => void) {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      model.ask({ system: systemPrompt(categories), user: userMessage(text), schema: answerSchema(categories), signal: stop.signal }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new Error("too slow")); stop.abort(); }, timeoutMs); }),
    ]);
    log("model", model.name);
    const answer = checkAnswer(raw, categories);
    log("check", answer ? "σωστή μορφή" : "δεν μπορεί να χρησιμοποιηθεί");
    return answer;
  } catch (e) {
    log("model", `απέτυχε: ${e instanceof Error ? e.message : "unknown"}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
