// =============================================================
// components/dashboard/ReviewReply.tsx
// =============================================================
// The professional's public answer under one review: write, change or
// remove it. Everybody sees it on the profile. The review itself cannot
// be touched by the professional.
// =============================================================

"use client";

import { useState } from "react";
import { MessageCircleReply } from "lucide-react";
import Button from "@/components/ui/Button";
import { ActionResult } from "@/components/booking/BookingActions";
import { createClient } from "@/lib/supabase/client";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";
import { useSay } from "@/lib/say";

export default function ReviewReply({ reviewId, initial }: { reviewId: string; initial: string | null }) {
  const say = useSay();
  const [saved,   setSaved]   = useState(initial);
  const [text,    setText]    = useState(initial ?? "");
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState(false);
  const [result,  setResult]  = useState<{ ok: boolean; text: string } | null>(null);

  async function save(next: string) {
    setWorking(true); setResult(null);
    const { error } = await createClient().rpc("reply_to_review", { p_review_id: reviewId, p_text: next });
    setWorking(false);
    if (error) return setResult({ ok: false, text: say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "It was not saved. Please try again.") });
    setSaved(next.trim() || null); setText(next.trim()); setEditing(false);
    setResult({ ok: true, text: next.trim() ? say("Η απάντησή σου φαίνεται στο προφίλ σου.", "Your answer is on your profile.") : say("Η απάντηση αφαιρέθηκε.", "The answer was removed.") });
    void sendWaitingEmails().catch(() => {});
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
      {saved && !editing && (
        <p style={{ margin: 0, padding: "0.625rem 0.875rem", borderLeft: "3px solid var(--color-primary)", backgroundColor: "var(--color-primary-bg)", borderRadius: "8px", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          <strong>{say("Η απάντησή σου:", "Your answer:")}</strong> {saved}
        </p>
      )}
      {editing ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(text); }} style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
          <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
            {say("Η απάντησή σου, τη βλέπουν όλοι", "Your answer, everybody sees it")}
            <textarea
              value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} required autoFocus
              style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "0.375rem", padding: "0.625rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "8px", fontSize: "1rem", fontFamily: "inherit", fontWeight: 400, lineHeight: 1.5, resize: "vertical" }}
            />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button type="submit" size="sm" loading={working}>{say("Δημοσίευση", "Publish")}</Button>
            <Button size="sm" variant="ghost" disabled={working} onClick={() => { setEditing(false); setText(saved ?? ""); }}>{say("Άκυρο", "Never mind")}</Button>
          </div>
        </form>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <Button size="sm" variant="outline" icon={MessageCircleReply} disabled={working} onClick={() => { setResult(null); setEditing(true); }}>
            {saved ? say("Αλλαγή απάντησης", "Change the answer") : say("Απάντησε δημόσια", "Answer in public")}
          </Button>
          {saved && <Button size="sm" variant="ghost" loading={working} onClick={() => save("")}>{say("Αφαίρεση", "Remove")}</Button>}
        </div>
      )}
      {result && <ActionResult ok={result.ok}>{result.text}</ActionResult>}
    </div>
  );
}
