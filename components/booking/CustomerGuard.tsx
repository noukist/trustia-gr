// =============================================================
// components/booking/CustomerGuard.tsx
// =============================================================
// At the end of a booking, only for the professional: no more requests
// from this customer, and a report for something serious (migration 157).
// Says what it does NOT do: a review stays possible, and an appointment
// that is booked stays booked.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { Ban, Flag, Undo2 } from "lucide-react";
import { blockCustomer, reportCustomer, type CustomerReason, type StandingResult } from "@/app/actions/standing";
import { ActionResult } from "@/components/booking/BookingActions";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";

export default function CustomerGuard({ bookingId, blocked, reported }: { bookingId: string; blocked: boolean; reported: boolean }) {
  const say = useSay();
  const [open,    setOpen]    = useState<"block" | "report" | null>(null);
  const [reason,  setReason]  = useState<CustomerReason | "">("");
  const [details, setDetails] = useState("");
  const [result,  setResult]  = useState<{ ok: boolean; text: string } | null>(null);
  const [busy,    startTrans] = useTransition();

  const REASONS: [CustomerReason, string][] = [
    ["customer_danger", say("Με απείλησε ή κινδύνεψα", "They threatened me, or I was in danger")],
    ["customer_abuse",  say("Προσβολές", "Insults")],
    ["customer_fake",   say("Ψεύτικο αίτημα", "A made-up request")],
  ];

  function run(work: () => Promise<StandingResult>, success: string) {
    setResult(null);
    startTrans(async () => {
      const answer = await work().catch((): StandingResult => ({ ok: false, error: "failed" }));
      if (answer.ok) { setOpen(null); setDetails(""); setReason(""); setResult({ ok: true, text: success }); return; }
      setResult({ ok: false, text:
        answer.error === "already_reported" ? say("Το έχεις ήδη αναφέρει. Θα το δει άνθρωπος.", "You have already reported this. A person will look at it.")
        : answer.error === "too_many" ? say("Έκανες πολλές αναφορές σήμερα. Γράψε μας από την Επικοινωνία.", "You have made many reports today. Write to us from the Contact page.")
        : say("Δεν στάλθηκε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.", "It was not sent. Check your connection and try again.") });
    });
  }
  function report(e: React.FormEvent) {
    e.preventDefault();
    if (!reason)         return setResult({ ok: false, text: say("Διάλεξε πρώτα τι έγινε.", "Choose first what happened.") });
    if (!details.trim()) return setResult({ ok: false, text: say("Γράψε δυο λόγια για το τι έγινε.", "Write a few words about what happened.") });
    run(() => reportCustomer(bookingId, reason, details), say("Ευχαριστούμε. Θα το δει άνθρωπος και θα σου γράψουμε.", "Thank you. A person will look at it and we will write to you."));
  }

  return (
    <section style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "16px", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text)" }}>
      <h2 style={{ margin: 0, fontSize: "1.0625rem", fontWeight: 700 }}>{say("Κάτι δεν πάει καλά με τον πελάτη;", "Is something wrong with this customer?")}</h2>
      {blocked && <p style={{ margin: 0 }}>{say("Δεν δέχεσαι νέα αιτήματα από αυτόν τον πελάτη.", "You accept no new requests from this customer.")}</p>}

      {open === "block" && (
        <div role="group" aria-label={say("Μη δέχομαι άλλα αιτήματα", "No more requests")}>
          <p style={{ margin: "0 0 0.75rem" }}>
            {say("Δεν θα μπορεί να σου στείλει νέο αίτημα από εδώ. Ένα ραντεβού που έχετε ήδη κλείσει μένει, και μπορεί ακόμα να γράψει κριτική.", "They will not be able to send you a new request here. An appointment you already have stays, and they can still write a review.")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button size="sm" loading={busy} autoFocus onClick={() => run(() => blockCustomer(bookingId, true), say("Έγινε. Δεν το λέμε στον πελάτη.", "Done. We do not tell the customer."))}>{say("Ναι, μη δέχομαι άλλα", "Yes, no more requests")}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(null)}>{say("Άκυρο", "Cancel")}</Button>
          </div>
        </div>
      )}

      {open === "report" && (
        <form onSubmit={report}>
          <fieldset style={{ margin: "0 0 0.75rem", padding: 0, border: "none" }}>
            <legend style={{ padding: 0, marginBottom: "0.375rem", fontWeight: 600 }}>{say("Τι έγινε;", "What happened?")}</legend>
            {REASONS.map(([value, label]) => (
              <label key={value} style={{ display: "flex", alignItems: "center", gap: "0.625rem", minHeight: "40px", cursor: "pointer" }}>
                <input type="radio" name="customer-reason" checked={reason === value} onChange={() => setReason(value)} style={{ width: "18px", height: "18px", accentColor: "var(--color-primary)" }} />{label}
              </label>
            ))}
          </fieldset>
          {reason === "customer_danger" && <p style={{ margin: "0 0 0.75rem", fontWeight: 600 }}>{say("Κινδυνεύεις τώρα; Πάρε πρώτα το", "Are you in danger right now? First call")} <a href="tel:100" style={{ color: "var(--color-danger-text)" }}>100</a> {say("(αστυνομία) ή το", "(police) or")} <a href="tel:112" style={{ color: "var(--color-danger-text)" }}>112</a>.</p>}
          <label htmlFor="customer-details" style={{ display: "block", marginBottom: "0.375rem", fontWeight: 600 }}>{say("Πες μας τι ξέρεις", "Tell us what you know")}</label>
          <textarea id="customer-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={4} maxLength={1000} disabled={busy}
            style={{ display: "block", width: "100%", boxSizing: "border-box", padding: "0.75rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg)", color: "var(--color-text)", font: "inherit", fontSize: "1rem", lineHeight: 1.6, resize: "vertical" }} />
          <p style={{ margin: "0.375rem 0 0.75rem", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {say("Για πληρωμές και διαφωνίες μιλήστε μεταξύ σας: το Trustia δεν κρίνει ποιος έχει δίκιο.", "For payments and disagreements, please talk to each other: Trustia does not judge who is right.")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button type="submit" size="sm" loading={busy}>{say("Στείλε την αναφορά", "Send the report")}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(null); setResult(null); }}>{say("Άκυρο", "Cancel")}</Button>
          </div>
        </form>
      )}

      {!open && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {blocked
            ? <Button size="sm" variant="outline" icon={Undo2} loading={busy} onClick={() => run(() => blockCustomer(bookingId, false), say("Μπορεί πάλι να σου στείλει αίτημα.", "They can send you requests again."))}>{say("Δέχομαι πάλι αιτήματα", "Accept requests again")}</Button>
            : <Button size="sm" variant="outline" icon={Ban} onClick={() => { setResult(null); setOpen("block"); }}>{say("Μη δέχομαι άλλα αιτήματα από αυτόν τον πελάτη", "No more requests from this customer")}</Button>}
          {reported
            ? <p style={{ margin: 0, alignSelf: "center", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{say("Η αναφορά σου περιμένει να τη δούμε.", "Your report is waiting for us.")}</p>
            : <Button size="sm" variant="ghost" icon={Flag} onClick={() => { setResult(null); setOpen("report"); }}>{say("Αναφορά πελάτη", "Report the customer")}</Button>}
        </div>
      )}
      {result && <ActionResult ok={result.ok}>{result.text}</ActionResult>}
    </section>
  );
}
