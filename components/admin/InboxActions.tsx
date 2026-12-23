// =============================================================
// components/admin/InboxActions.tsx
// =============================================================
// The buttons and the text box under an open message of the inbox.
//
// The site cannot receive email yet, so an answer leaves from the
// person's own mailbox: the text is saved here, for the colleagues, and
// opens ready in their email program. When info@ and support@ work, only
// send() below changes.
// =============================================================

"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { claimMessage, releaseMessage, setMessageClosed, writeEntry } from "@/app/actions/inbox";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Button from "@/components/ui/Button";
import type { InboxMessage } from "@/lib/inbox";

/** Longer links are cut or ignored by some email programs. A Greek letter counts as 6. */
const MAX_LINK = 1800;

export default function InboxActions({ message, mine }: { message: InboxMessage; mine: boolean }) {
  const [kind,  setKind]  = useState<"out" | "note">("out");
  const [text,  setText]  = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done,  setDone]  = useState<{ text: string; link?: string } | null>(null);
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
      const result = await writeEntry(id, mode, body).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
      if (!result.ok) { setError(result.message); return; }
      setText("");
      if (mode === "note") { setDone({ text: "Η σημείωση αποθηκεύτηκε." }); return; }

      const start = `mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: ${message.subject || "Trustia.gr"}`)}`;
      const full  = `${start}&body=${encodeURIComponent(body)}`;
      const fits  = full.length <= MAX_LINK;
      const copied = await navigator.clipboard.writeText(body).then(() => true, () => false);
      const link  = fits ? full : start;
      setDone({
        link,
        text: fits ? "Αποθηκεύτηκε και άνοιξε στο email σου. Πάτα εκεί αποστολή."
          : copied ? "Αποθηκεύτηκε. Το κείμενο είναι μεγάλο, οπότε το αντέγραψα: κάνε επικόλληση στο email που άνοιξε και πάτα αποστολή."
          : "Αποθηκεύτηκε. Το κείμενο είναι μεγάλο: αντέγραψέ το από πάνω στο email που άνοιξε και πάτα αποστολή.",
      });
      window.location.href = link;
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
        <textarea
          aria-label={mode === "out" ? "Κείμενο απάντησης" : "Κείμενο σημείωσης"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={5000}
          disabled={busy}
          style={{ display: "block", width: "100%", padding: "0.75rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", font: "inherit", fontSize: "1rem", lineHeight: 1.6, resize: "vertical" }}
        />
        <p className="inbox-muted" style={{ margin: "0.5rem 0 0.875rem" }}>
          {mode === "out" ? "Φεύγει από το δικό σου email, και ο πελάτης βλέπει τη διεύθυνσή σου." : "Τη βλέπει μόνο το προσωπικό, ποτέ ο πελάτης."}
        </p>
        <Button type="submit" loading={busy}>{mode === "out" ? "Αποθήκευση και άνοιγμα στο email μου" : "Αποθήκευση σημείωσης"}</Button>
        {error && <p role="alert" style={{ marginTop: "0.75rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}
        {done && (
          <p role="status" style={{ marginTop: "0.75rem", fontSize: "0.875rem", lineHeight: 1.5 }}>
            {done.text} {done.link && <a href={done.link} style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>Δεν άνοιξε; Πάτα εδώ.</a>}
          </p>
        )}
      </form>
    </div>
  );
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
