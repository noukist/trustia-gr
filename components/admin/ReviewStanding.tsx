// =============================================================
// components/admin/ReviewStanding.tsx
// =============================================================
// Inside a report about a review: take the review down with one of the
// four reasons of the reviews policy, or put it back (migration 105).
// The database checks the rights, tells the customer and writes the
// history; this only asks.
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { EyeOff, Loader2, Undo2 } from "lucide-react";
import { restoreReview, takeDownReview } from "@/app/actions/staff";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { REVIEW_REASONS, type ReviewReason } from "@/lib/review-reasons";

interface Props {
  reviewId: string;
  /** Why it is down, or null while it is on the site */
  down:     string | null;
  /** What the user chose when reporting: the first guess for the reason */
  reported: string;
  onChange: (down: ReviewReason | null) => void;
}

const button: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: "0.375rem", minHeight: "40px", padding: "0.375rem 0.875rem",
  border: "1.5px solid var(--color-border)", borderRadius: "8px", backgroundColor: "transparent", color: "var(--color-text)",
  fontSize: "0.8125rem", fontWeight: 700, fontFamily: "inherit", cursor: "pointer",
};
const failed = { ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." };

export default function ReviewStanding({ reviewId, down, reported, onChange }: Props) {
  const [open, setOpen]     = useState(false);
  const [reason, setReason] = useState<ReviewReason | "">(reported in REVIEW_REASONS ? (reported as ReviewReason) : "");
  const [note, setNote]     = useState("");
  const [busy, setBusy]     = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // The form closes and the page gets shorter: on a phone the answer would be off the screen
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (result?.ok) box.current?.scrollIntoView({ block: "center" }); }, [result]);
  useKeepFocus(box, `${open} ${down}`, !busy);

  async function takeDown() {
    if (!reason) return setResult({ ok: false, text: "Διάλεξε πρώτα λόγο." });
    setBusy(true); setResult(null);
    const answer = await takeDownReview(reviewId, reason, note).catch(() => failed);
    setBusy(false);
    if (!answer.ok) return setResult({ ok: false, text: answer.message });
    setOpen(false); setNote("");
    setResult({ ok: true, text: "Η κριτική κατέβηκε και ο πελάτης ενημερώθηκε." });
    onChange(reason);
  }

  async function restore() {
    setBusy(true); setResult(null);
    const answer = await restoreReview(reviewId).catch(() => failed);
    setBusy(false);
    if (!answer.ok) return setResult({ ok: false, text: answer.message });
    setResult({ ok: true, text: "Η κριτική φαίνεται ξανά στο site." });
    onChange(null);
  }

  return (
    <div ref={box} style={{ marginTop: "0.625rem", fontSize: "0.8375rem", color: "var(--color-text)" }}>
      {down !== null ? (
        <>
          <p style={{ margin: "0 0 0.5rem" }}><b>Η κριτική είναι κατεβασμένη.</b> {REVIEW_REASONS[down as ReviewReason]?.staff}</p>
          <button type="button" onClick={restore} disabled={busy} style={button}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} {busy ? "Περίμενε…" : "Βάλε την πίσω"}
          </button>
        </>
      ) : !open ? (
        <button type="button" onClick={() => { setOpen(true); setResult(null); }} style={button}><EyeOff size={14} /> Κατέβασε την κριτική</button>
      ) : (
        <fieldset disabled={busy} style={{ margin: 0, padding: "0.875rem 1rem", border: "1.5px solid var(--color-border)", borderRadius: "10px" }}>
          <legend style={{ padding: "0 0.375rem", fontWeight: 700 }}>Γιατί κατεβαίνει;</legend>
          <p style={{ margin: "0 0 0.5rem", color: "var(--color-text-muted)" }}>Μια κακή κριτική δεν είναι λόγος. Ο πελάτης μαθαίνει τον λόγο που διαλέγεις.</p>
          {(Object.keys(REVIEW_REASONS) as ReviewReason[]).map((id) => (
            <label key={id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: "40px", cursor: "pointer" }}>
              <input type="radio" name={`why-${reviewId}`} checked={reason === id} onChange={() => { setReason(id); setResult(null); }} style={{ width: "18px", height: "18px", accentColor: "var(--color-primary)" }} />
              {REVIEW_REASONS[id].staff}
            </label>
          ))}
          <label style={{ display: "block", margin: "0.5rem 0 0.75rem" }}>
            Σημείωση για το ιστορικό (προαιρετική, δεν τη βλέπει ο πελάτης)
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
              style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "0.25rem", padding: "0.5rem 0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "8px", backgroundColor: "var(--color-bg-elevated, #fff)", color: "inherit", fontSize: "1rem", fontFamily: "inherit" }} />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <button type="button" onClick={takeDown} style={{ ...button, borderColor: "var(--color-danger)", color: "var(--color-danger)" }}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <EyeOff size={14} />} {busy ? "Κατεβαίνει…" : "Ναι, κατέβασέ την"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setResult(null); }} style={button}>Άκυρο</button>
          </div>
        </fieldset>
      )}
      {result && <p role={result.ok ? "status" : "alert"} style={{ margin: "0.5rem 0 0", fontWeight: 600, color: result.ok ? "var(--color-text)" : "var(--color-danger)" }}>{result.text}</p>}
    </div>
  );
}
