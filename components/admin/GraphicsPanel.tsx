// =============================================================
// components/admin/GraphicsPanel.tsx
// =============================================================
// Part of the admin tab "Εμφάνιση": which season the homepage house
// shows, and whether categories have their large 3D object.
// Choosing a season shows it in the preview; visitors see it after
// "Αποθήκευση".
// =============================================================

"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import Button from "@/components/ui/Button";
import { saveGraphics } from "@/app/actions/save-graphics";
import type { GraphicsSettings, Season } from "@/lib/graphics";

const NAMES: Record<Season, string> = { none: "Κανονικό", christmas: "Χριστούγεννα", easter: "Πάσχα" };

const SEASONS: { value: GraphicsSettings["season"]; label: string; hint: string }[] = [
  { value: "auto",      label: "Αυτόματα",      hint: "Χριστούγεννα 1/12 έως 7/1. Πάσχα από 2 εβδομάδες πριν έως 1 μετά." },
  { value: "none",      label: NAMES.none,      hint: "Χωρίς στολισμό, όλο τον χρόνο." },
  { value: "christmas", label: NAMES.christmas, hint: "Χιόνι, λαμπάκια και δέντρο." },
  { value: "easter",    label: NAMES.easter,    hint: "Κόκκινα αυγά, λουλούδια και λαμπάδες." },
];

export default function GraphicsPanel({ saved: initial, today, onSeason }: {
  saved:    GraphicsSettings;
  /** What "Αυτόματα" shows today */
  today:    Season;
  /** Called when a season is chosen, to show it in the preview */
  onSeason: (season: GraphicsSettings["season"]) => void;
}) {
  const [saved,  setSaved]  = useState(initial);
  const [draft,  setDraft]  = useState(initial);
  const [busy,   setBusy]   = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = draft.season !== saved.season || draft.category3d !== saved.category3d;

  function edit(next: Partial<GraphicsSettings>) {
    setDraft((d) => ({ ...d, ...next }));
    setStatus(null);
  }

  async function save() {
    setBusy(true);
    const result = await saveGraphics(draft).catch(() => ({ ok: false, message: undefined }));
    setBusy(false);
    if (result.ok) setSaved(draft);
    setStatus({ ok: result.ok, text: result.ok ? "Αποθηκεύτηκε." : result.message ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." });
  }

  return (
    <section aria-labelledby="graphics-title" style={{ borderTop: "1px solid var(--color-border)", marginTop: "1.75rem", paddingTop: "1.5rem" }}>
      <h3 id="graphics-title" style={{ fontSize: "1rem", fontWeight: 700, margin: "0 0 0.75rem" }}>Γραφικά</h3>

      <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
        <legend style={{ fontSize: "0.875rem", fontWeight: 600, padding: 0, marginBottom: "0.5rem" }}>Το σπίτι στην αρχική</legend>
        {SEASONS.map((s) => (
          <label key={s.value} style={{ display: "flex", gap: "0.625rem", alignItems: "flex-start", padding: "0.5rem 0", cursor: "pointer" }}>
            <input
              type="radio"
              name="season"
              checked={draft.season === s.value}
              onChange={() => { edit({ season: s.value }); onSeason(s.value); }}
              style={{ width: "18px", height: "18px", marginTop: "1px", accentColor: "var(--color-primary)", flexShrink: 0 }}
            />
            <span>
              <span style={{ display: "block", fontSize: "0.875rem", fontWeight: 600 }}>
                {s.label}{s.value === "auto" && ` (σήμερα: ${NAMES[today]})`}
              </span>
              <span style={{ display: "block", fontSize: "0.75rem", lineHeight: 1.45, color: "var(--color-text-muted)" }}>{s.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label style={{ display: "flex", gap: "0.625rem", alignItems: "flex-start", padding: "0.75rem 0 0", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={draft.category3d}
          onChange={(e) => edit({ category3d: e.target.checked })}
          style={{ width: "18px", height: "18px", marginTop: "1px", accentColor: "var(--color-primary)", flexShrink: 0 }}
        />
        <span>
          <span style={{ display: "block", fontSize: "0.875rem", fontWeight: 600 }}>3D στις κατηγορίες</span>
          <span style={{ display: "block", fontSize: "0.75rem", lineHeight: 1.45, color: "var(--color-text-muted)" }}>
            Μεγάλο αντικείμενο στην κορυφή κάθε κατηγορίας. Αν το κλείσεις, μένουν μικρά εικονίδια.
          </span>
        </span>
      </label>

      <div style={{ marginTop: "1rem" }}>
        <Button onClick={save} loading={busy} disabled={!changed}>Αποθήκευση γραφικών</Button>
      </div>
      {status && (
        <p role="status" style={{ display: "flex", gap: "0.375rem", alignItems: "center", fontSize: "0.875rem", fontWeight: 600, margin: "0.75rem 0 0", color: status.ok ? "var(--color-text)" : "var(--color-danger-text)" }}>
          {status.ok && <Check size={16} aria-hidden="true" />}
          {status.text}
        </p>
      )}
    </section>
  );
}
