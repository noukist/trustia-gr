// =============================================================
// components/admin/DangerTab.tsx
// =============================================================
// Admin, tab "Κίνδυνος": the one thing that the right pros.hide allows.
// Made for somebody who opens it rarely, on a phone, in a hurry: find
// the profile, write why, hide it. A Global admin decides later.
// The database checks everything again (migration 155).
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { findProfile, hideProfile, undoHide, type FoundProfile } from "@/app/actions/staff";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

const failed = { ok: false as const, message: "Δεν έγινε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά." };

export default function DangerTab({ categoryNames }: { categoryNames: Record<string, string> }) {
  const [text,   setText]   = useState("");
  const [found,  setFound]  = useState<FoundProfile[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [why,    setWhy]    = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy,   startTrans] = useTransition();

  const look = async () => {
    const answer = await findProfile(text).catch(() => failed);
    if (answer.ok) setFound(answer.found);
    return answer;
  };
  function search(e: React.FormEvent) {
    e.preventDefault();
    setResult(null); setChosen(null);
    if (text.trim().length < 3) { setResult({ ok: false, text: "Γράψε τουλάχιστον 3 γράμματα." }); return; }
    startTrans(async () => { const answer = await look(); if (!answer.ok) setResult({ ok: false, text: answer.message }); });
  }
  function act(work: () => ReturnType<typeof hideProfile>, success: string) {
    setResult(null);
    startTrans(async () => {
      const answer = await work().catch(() => failed);
      if (!answer.ok) { setResult({ ok: false, text: answer.message }); return; }
      setChosen(null); setWhy("");
      setResult({ ok: true, text: success });
      await look();
    });
  }

  return (
    <div style={{ maxWidth: "640px" }}>
      <h2 style={{ fontSize: "1.25rem", fontWeight: 800, margin: "0 0 0.25rem" }}>Κίνδυνος</h2>
      <p style={{ margin: "0 0 1.25rem", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
        Μόνο όταν μπορεί να πάθει κάποιος κακό. Το προφίλ κρύβεται αμέσως, το μαθαίνουν ο επαγγελματίας και οι Global admin, και εκείνοι αποφασίζουν.
        Για κακές κριτικές, χρήματα ή διαφωνίες δεν κρύβουμε προφίλ. <b>Αν κινδυνεύει κάποιος τώρα, πάρε το 112.</b>
      </p>
      <form onSubmit={search} style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div style={{ flex: "1 1 240px" }}>
          <Input label="Όνομα, τηλέφωνο ή σύνδεσμος του προφίλ" value={text} onChange={(e) => setText(e.target.value)} type="search" />
        </div>
        <Button type="submit" loading={busy && !chosen}>Βρες το</Button>
      </form>
      {result && <p role={result.ok ? "status" : "alert"} style={{ margin: "0 0 1rem", padding: "0.75rem 1rem", borderRadius: "10px", fontSize: "0.9375rem", lineHeight: 1.5, backgroundColor: result.ok ? "var(--color-success-bg)" : "var(--color-danger-bg)" }}>{result.text}</p>}
      {found?.length === 0 && <p style={{ fontSize: "0.9375rem" }}>Δεν βρέθηκε προφίλ. Δοκίμασε μόνο το επίθετο, ή τον σύνδεσμο.</p>}
      {!!found?.length && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.625rem" }}>
          {found.map((p) => (
            <li key={p.id} style={{ padding: "0.875rem 1rem", border: "1.5px solid var(--color-border)", borderRadius: "12px", backgroundColor: "var(--color-bg-elevated)", fontSize: "0.9375rem" }}>
              <p style={{ margin: "0 0 0.625rem", lineHeight: 1.5 }}><b>{p.name}</b><br /><span style={{ color: "var(--color-text-muted)" }}>{[categoryNames[p.category_id], p.city].filter(Boolean).join(" · ")}</span></p>
              {p.mine ? (
                <><p style={{ margin: "0 0 0.625rem" }}>Το έκρυψες. Περιμένει έναν Global admin.</p>
                  <Button size="sm" variant="outline" loading={busy} aria-label={`Ήταν λάθος: ${p.name}`} onClick={() => act(() => undoHide(p.id), "Το προφίλ φαίνεται ξανά.")}>Ήταν λάθος, να φαίνεται ξανά</Button></>
              ) : p.status !== "active" ? <p style={{ margin: 0 }}>Δεν φαίνεται στο site.</p>
              : chosen === p.id ? (
                <form onSubmit={(e) => { e.preventDefault(); act(() => hideProfile(p.id, why), "Το προφίλ κρύφτηκε. Ειδοποιήσαμε τους Global admin."); }}>
                  <label style={{ display: "block", fontWeight: 600 }}>
                    Τι έμαθες; Το διαβάζουν μόνο οι Global admin.
                    <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={500} required disabled={busy} autoFocus
                      style={{ display: "block", width: "100%", boxSizing: "border-box", margin: "0.375rem 0 0.625rem", padding: "0.625rem 0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg)", color: "var(--color-text)", font: "inherit", fontWeight: 400, fontSize: "1rem", resize: "vertical" }} />
                  </label>
                  <span style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                    <Button type="submit" size="sm" loading={busy}>Κρύψε το τώρα</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setChosen(null)}>Άκυρο</Button>
                  </span>
                </form>
              ) : <Button size="sm" aria-label={`Κρύψε το προφίλ: ${p.name}`} onClick={() => { setResult(null); setChosen(p.id); }}>Κρύψε το προφίλ</Button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
