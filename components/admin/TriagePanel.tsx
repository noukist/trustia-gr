// =============================================================
// components/admin/TriagePanel.tsx
// =============================================================
// Part of the admin tab "Ρυθμίσεις": the switch of the request triage
// and a place to try it before visitors see it. Under each answer are
// the steps that led to it, so a wrong answer can be explained.
// =============================================================

"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { useCategories } from "@/components/CategoriesProvider";
import { saveTriageSwitch, tryTriage } from "@/app/actions/triage";
import { ADVICE } from "@/lib/ai/triage/advice";
import { MAX_LETTERS } from "@/lib/ai/triage/guard";
import { findCategory } from "@/lib/categories";
import type { TriageResult, TriageStep } from "@/lib/ai/triage/types";

const STEP_NAME: Record<TriageStep["step"], string> = {
  input:  "Έλεγχος κειμένου",
  danger: "Έλεγχος κινδύνου",
  limit:  "Όριο κλήσεων",
  model:  "Μοντέλο AI",
  check:  "Έλεγχος απάντησης",
  rules:  "Κανόνες με λέξεις",
};

export default function TriagePanel({ enabled: initial, model, usage }: {
  enabled: boolean;
  /** Name of the connected model, or null */
  model:   string | null;
  /** Paid calls so far, or null when the counter is not there yet */
  usage:   { day: number; month: number } | null;
}) {
  const categories = useCategories();
  const [enabled, setEnabled] = useState(initial);
  const [busy,    setBusy]    = useState<"switch" | "try" | null>(null);
  const [status,  setStatus]  = useState("");
  const [text,    setText]    = useState("");
  const [result,  setResult]  = useState<TriageResult | null>(null);
  const names = (ids: string[]) => ids.map((id) => findCategory(categories, id)?.nameEl ?? id).join(", ");

  async function flip() {
    setBusy("switch");
    const { ok } = await saveTriageSwitch(!enabled).catch(() => ({ ok: false }));
    if (ok) setEnabled(!enabled);
    setStatus(ok ? (enabled ? "Έκλεισε." : "Άνοιξε. Οι επισκέπτες το βλέπουν στην αρχική.") : "Δεν αποθηκεύτηκε. Δοκίμασε ξανά.");
    setBusy(null);
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy("try");
    setStatus("");
    const answer = await tryTriage(text).catch(() => null);
    setResult(answer);
    if (!answer) setStatus("Δεν ήρθε απάντηση. Δοκίμασε ξανά.");
    setBusy(null);
  }

  const answer = result?.answer;
  return (
    <section aria-labelledby="triage-title" style={{ background: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "16px", padding: "1.25rem 1.5rem", marginBottom: "1.5rem" }}>
      <h2 id="triage-title" style={{ fontSize: "1.0625rem", fontWeight: 800, margin: "0 0 0.25rem" }}>Αναζήτηση με δικά σου λόγια</h2>
      <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        Ο πελάτης γράφει στην αρχική τι συμβαίνει και βλέπει ποια υπηρεσία ταιριάζει.{" "}
        {model
          ? <>Απαντά το {model}{usage && `: ${usage.day} κλήσεις το τελευταίο 24ωρο, ${usage.month} τις τελευταίες 30 ημέρες`}.</>
          : "Δεν είναι συνδεδεμένο μοντέλο AI: απαντούν δωρεάν κανόνες με λέξεις."}
      </p>

      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <strong style={{ fontSize: "0.9375rem" }}>{enabled ? "Ανοιχτό για όλους" : "Κλειστό για τους επισκέπτες"}</strong>
        <Button type="button" variant={enabled ? "outline" : "primary"} size="sm" onClick={flip} disabled={busy !== null}>
          {busy === "switch" ? "Αποθηκεύεται…" : enabled ? "Κλείσε το" : "Άνοιξέ το"}
        </Button>
      </div>

      <form onSubmit={run} style={{ display: "flex", gap: "0.625rem", flexWrap: "wrap" }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_LETTERS}
          required
          aria-label="Δοκίμασε ένα αίτημα"
          placeholder="π.χ. τρέχει νερό κάτω από τον νεροχύτη"
          style={{ flex: "1 1 260px", minHeight: "42px", padding: "0 0.875rem", border: "1.5px solid var(--color-border-strong)", borderRadius: "8px", font: "inherit", fontSize: "0.9375rem" }}
        />
        <Button type="submit" variant="primary" size="sm" disabled={busy !== null}>{busy === "try" ? "Ψάχνει…" : "Δοκιμή"}</Button>
      </form>

      <div role="status">
        {status && <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem" }}>{status}</p>}
        {result && answer && (
          <div style={{ marginTop: "1rem", fontSize: "0.9375rem", lineHeight: 1.55 }}>
            <p style={{ margin: "0 0 0.5rem" }}>
              <strong>
                {answer.kind === "services" && names(answer.categoryIds)}
                {answer.kind === "danger" && ADVICE[answer.danger].el}
                {answer.kind === "nothing" && "Δεν ταιριάζει καμία υπηρεσία"}
              </strong>
            </p>
            <ol style={{ listStyle: "decimal", margin: 0, paddingLeft: "1.25rem", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
              {result.steps.map((s, i) => <li key={i}>{STEP_NAME[s.step]}: {s.note}</li>)}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
