// =============================================================
// components/dashboard/ObjectionForm.tsx
// =============================================================
// "Tell us your side", once, when a profile was stopped. Says before the
// press that there is only one, so nobody wastes it on "why?".
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { objectToStop, type StandingResult } from "@/app/actions/standing";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";

export default function ObjectionForm() {
  const say = useSay();
  const [open,  setOpen]  = useState(false);
  const [text,  setText]  = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy,  startTrans] = useTransition();

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) { setError(say("Γράψε πρώτα τι έγινε.", "Write first what happened.")); return; }
    setError(null);
    startTrans(async () => {
      const result = await objectToStop(text).catch((): StandingResult => ({ ok: false, error: "failed" }));
      if (!result.ok) setError(result.error === "already_said"
        ? say("Μας έχεις ήδη γράψει, ή το προφίλ άλλαξε στο μεταξύ. Άνοιξε ξανά τη σελίδα.", "You have already written to us, or the profile has changed. Open the page again.")
        : say("Δεν στάλθηκε. Ό,τι έγραψες είναι ακόμα εδώ, δοκίμασε ξανά.", "It was not sent. What you wrote is still here, try again."));
    });
  }

  if (!open) return (
    <p style={{ margin: "0 0 0.625rem" }}>
      <Button size="sm" onClick={() => setOpen(true)}>{say("Πες μας τη δική σου πλευρά", "Tell us your side")}</Button>
    </p>
  );
  return (
    <form onSubmit={send} style={{ margin: "0 0 0.75rem" }}>
      <label htmlFor="objection" style={{ display: "block", marginBottom: "0.375rem", fontWeight: 600 }}>
        {say("Τι πιστεύεις ότι έγινε λάθος;", "What do you think went wrong?")}
      </label>
      <textarea id="objection" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={2000} disabled={busy} autoFocus aria-describedby="objection-hint"
        style={{ display: "block", width: "100%", boxSizing: "border-box", padding: "0.75rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", font: "inherit", fontSize: "1rem", lineHeight: 1.6, resize: "vertical" }} />
      <p id="objection-hint" style={{ margin: "0.375rem 0 0.75rem", fontSize: "0.8125rem" }}>
        {say("Στέλνεται μία φορά, γι' αυτό γράψε ό,τι θέλεις να ξέρουμε. Το διαβάζει άνθρωπος.", "You can send it once, so write everything you want us to know. A person reads it.")}
      </p>
      <Button type="submit" size="sm" loading={busy}>{say("Στείλε το", "Send it")}</Button>
      {error && <p role="alert" style={{ margin: "0.625rem 0 0", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}
    </form>
  );
}
