// =============================================================
// components/admin/InboxActions.tsx
// =============================================================
// The buttons and the text box under an open message of the inbox.
// An answer leaves as an email from info@trustia.gr.
// =============================================================

"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { answerCustomer, claimMessage, releaseMessage, sendAnswer, setMessageClosed, writeNote } from "@/app/actions/inbox";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Button from "@/components/ui/Button";
import type { InboxMessage } from "@/lib/inbox";
import { READY_ANSWERS, answerFor } from "@/lib/ready-answers";

export default function InboxActions({ message, mine }: { message: InboxMessage; mine: boolean }) {
  const [kind,  setKind]  = useState<"out" | "note">("out");
  const [text,  setText]  = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done,  setDone]  = useState<string | null>(null);
  const [busy,  startTrans] = useTransition();

  const { id } = message;
  const taken  = message.assigned_to !== null && !mine;   // by a colleague
  const closed = message.status === "closed";
  // On a colleague's message only notes are possible
  const mode   = taken ? "note" : kind;

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) { setError("Γράψε πρώτα το κείμενο."); return; }
    setError(null);
    setDone(null);
    startTrans(async () => {
      const result = await (mode === "note" ? writeNote(id, body) : answerCustomer(id, body))
        .catch(() => ({ ok: false as const, message: "Η σύνδεση κόπηκε. Δες αν το κείμενο φαίνεται πιο πάνω πριν το ξαναστείλεις." }));
      // Saved but not sent: it stands above with its own button, so not here a second time
      if (result.ok || ("saved" in result && result.saved)) setText("");
      if (result.ok) setDone(mode === "note" ? "Η σημείωση αποθηκεύτηκε." : `Στάλθηκε στο ${message.email}.`);
      else setError(result.message);
    });
  }

  return (
    <div style={{ marginTop: "1.25rem", paddingTop: "1.25rem", borderTop: "1px solid var(--color-border)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1.25rem" }}>
        {message.assigned_to === null && <ConfirmButton key="claim" variant="primary" action={() => claimMessage(id)}>Το αναλαμβάνω</ConfirmButton>}
        {taken && <ConfirmButton key="over" question={`Το έχει: ${message.assigned_name ?? "άλλος"}. Να το πάρεις εσύ;`} yes="Ναι, το παίρνω" action={() => claimMessage(id, true)}>Το παίρνω εγώ</ConfirmButton>}
        {!taken && <ConfirmButton key={closed ? "reopen" : "close"} action={() => setMessageClosed(id, !closed)}>{closed ? "Άνοιξέ το ξανά" : "Κλείσιμο"}</ConfirmButton>}
        {mine && !closed && <ConfirmButton key="release" variant="ghost" action={() => releaseMessage(id)}>Το αφήνω για άλλον</ConfirmButton>}
      </div>

      <form onSubmit={send}>
        {!taken && (
          <div role="radiogroup" aria-label="Τι γράφεις" style={{ display: "flex", flexWrap: "wrap", gap: "1rem", marginBottom: "0.625rem", fontSize: "0.9375rem" }}>
            {([["out", "Απάντηση στον πελάτη"], ["note", "Σημείωση για την ομάδα"]] as const).map(([value, label]) => (
              <label key={value} style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
                <input type="radio" name="kind" checked={kind === value} onChange={() => { setKind(value); setDone(null); }} style={{ accentColor: "var(--color-primary)" }} />
                {label}
              </label>
            ))}
          </div>
        )}
        {mode === "out" && (
          <select
            aria-label="Έτοιμη απάντηση"
            value=""
            disabled={busy}
            onChange={(e) => {
              const ready = READY_ANSWERS.find((a) => a.id === e.target.value);
              // Under what is already written: nothing typed is lost
              if (ready) setText((now) => [now.trim(), answerFor(ready, message.message ?? "")].filter(Boolean).join("\n\n"));
            }}
            style={{ display: "block", maxWidth: "100%", marginBottom: "0.625rem", padding: "0.5rem 0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", font: "inherit", fontSize: "1rem" }}
          >
            <option value="">Έτοιμη απάντηση…</option>
            {READY_ANSWERS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        )}
        <textarea
          aria-label={mode === "out" ? "Κείμενο απάντησης" : "Κείμενο σημείωσης"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={mode === "out" && text.length > 200 ? 12 : 5}
          maxLength={5000}
          disabled={busy}
          style={{ display: "block", width: "100%", padding: "0.75rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", font: "inherit", fontSize: "1rem", lineHeight: 1.6, resize: "vertical" }}
        />
        <p className="inbox-muted" style={{ margin: "0.5rem 0 0.875rem" }}>
          {mode === "out" ? `Φεύγει από το info@trustia.gr προς το ${message.email}. Ο πελάτης δεν βλέπει το δικό σου όνομα ή email.` : "Τη βλέπει μόνο το προσωπικό, ποτέ ο πελάτης."}
        </p>
        <Button type="submit" loading={busy}>{mode === "out" ? "Αποστολή απάντησης" : "Αποθήκευση σημείωσης"}</Button>
        {error && <p role="alert" style={{ marginTop: "0.75rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}
        {done && <p role="status" style={{ marginTop: "0.75rem", fontSize: "0.875rem", lineHeight: 1.5 }}>{done}</p>}
      </form>
    </div>
  );
}

/** Under an answer that did not leave */
export function SendAgain({ entry }: { entry: string }) {
  return <ConfirmButton action={() => sendAnswer(entry)}>Στείλε ξανά</ConfirmButton>;
}

/** Looks for new messages every minute while the page is in view. A text being written stays. */
export function InboxRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
