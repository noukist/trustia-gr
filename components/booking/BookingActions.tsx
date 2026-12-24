// =============================================================
// components/booking/BookingActions.tsx
// =============================================================
// The buttons of a booking, the same in the lists and on its own page.
//
// Every button shows a spinner while it works and then says, in words,
// whether it worked. "No", "cancel" and "it did not happen" first ask
// for a reason: choosing one is also the "are you sure?".
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { Check, CircleAlert, X } from "lucide-react";
import Button from "@/components/ui/Button";
import { useSay, type Say } from "@/lib/say";
import { REASONS, myReasonLabel, type BookingAction, type BookingSide } from "@/lib/bookings";
import { changeBooking, playAnswer, type BookingError } from "@/app/actions/booking";

export function bookingErrorText(error: BookingError, say: Say): string {
  switch (error) {
    case "signed_out":        return say("Η σύνδεσή σου έληξε. Συνδέσου ξανά και δοκίμασε πάλι.", "You were signed out. Sign in and try again.");
    case "not_yours":         return say("Αυτό δεν μπορείς να το αλλάξεις εσύ.", "You cannot change this.");
    case "changed_meanwhile": return say("Κάτι άλλαξε στο μεταξύ. Βλέπεις τώρα την τωρινή κατάσταση.", "Something changed meanwhile. You now see how things stand.");
    case "too_early":         return say("Δεν ήρθε ακόμα η ώρα του ραντεβού.", "The appointment has not started yet.");
    case "too_late":          return say("Η ώρα του ραντεβού πέρασε, οπότε αυτό δεν γίνεται πια.", "The time of the appointment has passed, so this is no longer possible.");
    default:                  return say("Δεν αποθηκεύτηκε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.", "It was not saved. Check your connection and try again.");
  }
}

/** What a button says once it has worked */
function doneText(action: BookingAction, side: BookingSide, say: Say): string {
  switch (action) {
    case "accept":       return say("Το ραντεβού κλείστηκε. Ειδοποιήσαμε τον πελάτη.", "Booked. We told the customer.");
    case "decline":      return say("Εντάξει. Ειδοποιήσαμε τον πελάτη.", "All right. We told the customer.");
    case "cancel":       return side === "customer"
      ? say("Ακυρώθηκε. Ειδοποιήσαμε τον επαγγελματία.", "Cancelled. We told the professional.")
      : say("Ακυρώθηκε. Ειδοποιήσαμε τον πελάτη.", "Cancelled. We told the customer.");
    default:             return say("Ευχαριστούμε, το σημειώσαμε.", "Thank you, noted.");
  }
}

/** Success or failure, read out by screen readers too */
export function ActionResult({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? Check : CircleAlert;
  return (
    <p
      role={ok ? "status" : "alert"}
      style={{
        display: "flex", gap: "0.5rem", alignItems: "flex-start", margin: 0, padding: "0.625rem 0.875rem",
        borderRadius: "10px", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)",
        backgroundColor: ok ? "var(--color-primary-bg)" : "var(--color-danger-bg)",
      }}
    >
      <Icon size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.15rem", color: ok ? "var(--color-primary-text)" : "var(--color-danger-text)" }} />
      <span>{children}</span>
    </p>
  );
}

export interface BookingActionsProps {
  bookingId: string;
  side:      BookingSide;
  status:    string;
  /** The hour has come, see hasStarted() */
  started:   boolean;
  /** see canSayHappened() */
  canSayDone: boolean;
  /** What this side already answered to "did it happen?" */
  answered:  boolean | null;
  /** Demo: nobody is behind this professional, the customer plays the answer */
  playable?: boolean;
}

export default function BookingActions(props: BookingActionsProps) {
  const { bookingId, side, status, started, canSayDone, answered, playable } = props;
  const say = useSay();
  const [working, startWork] = useTransition();
  const [pressed, setPressed] = useState("");                                // which button shows the spinner
  const [asking,  setAsking]  = useState<keyof typeof REASONS | null>(null); // whose reasons are open
  const [result,  setResult]  = useState<{ ok: boolean; text: string } | null>(null);

  function press(name: string, work: () => ReturnType<typeof changeBooking>, success: string) {
    setPressed(name);
    setResult(null);
    startWork(async () => {
      // A lost connection throws instead of answering
      const answer = await work().catch(() => ({ ok: false as const, error: "failed" as const }));
      setResult(answer.ok ? { ok: true, text: success } : { ok: false, text: bookingErrorText(answer.error, say) });
      if (answer.ok) setAsking(null);
    });
  }
  const change = (action: BookingAction, reason: string | null = null) =>
    press(action + (reason ?? ""), () => changeBooking(bookingId, action, reason), doneText(action, side, say));
  const button = (name: string) => ({ loading: working && pressed === name, disabled: working });

  // ── Which buttons this side has now ──
  const isPro     = side === "professional";
  const answers   = isPro && status === "pending";
  const plays     = !!playable && !isPro && status === "pending";
  const saysDone  = canSayDone && answered === null && status === "confirmed";
  // The customer may correct "it did not happen", or object to "it was done"
  const corrects  = !isPro && status === "no_show";
  const objects   = !isPro && status === "completed" && answered === null;
  const cancels   = (status === "confirmed" && !started) || (status === "pending" && !isPro);
  if (!answers && !plays && !saysDone && !corrects && !objects && !cancels && !result) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      {plays && !asking && (
        <div style={{ padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-accent-bg)" }}>
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)" }}>
            <strong>{say("Είμαστε ακόμα σε demo, σύντομα κοντά σας!", "We are still a demo. The real thing is coming soon!")}</strong>{" "}
            {say("Το προφίλ είναι φανταστικό και δεν θα απαντήσει κανείς. Διάλεξε εσύ την απάντηση, για να δεις τι γίνεται.", "This profile is made up and nobody will answer. Choose the answer yourself to see what happens.")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button size="sm" {...button("play-yes")} onClick={() => press("play-yes", () => playAnswer(bookingId, true), say("Δέχτηκε. Το ραντεβού κλείστηκε.", "Accepted. The appointment is booked."))}>{say("Δέχεται", "Accepts")}</Button>
            <Button size="sm" variant="outline" {...button("play-no")} onClick={() => press("play-no", () => playAnswer(bookingId, false), say("Δεν μπορεί εκείνη την ημέρα.", "Not available that day."))}>{say("Αρνείται", "Declines")}</Button>
          </div>
        </div>
      )}

      {asking ? (
        // ── The reasons ──
        <fieldset style={{ border: "1.5px solid var(--color-border)", borderRadius: "12px", padding: "0.875rem 1rem", margin: 0, minWidth: 0 }}>
          <legend style={{ padding: "0 0.375rem", fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text)" }}>
            {asking === "cancel" ? say("Γιατί ακυρώνεις;", "Why are you cancelling?")
              : asking === "decline" ? say("Γιατί δεν μπορείς;", "Why not?")
              : say("Τι έγινε;", "What happened?")}
          </legend>
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {isPro ? say("Μόλις διαλέξεις, το μαθαίνει ο πελάτης.", "Once you choose, the customer is told.")
                   : say("Μόλις διαλέξεις, το μαθαίνει ο επαγγελματίας.", "Once you choose, the professional is told.")}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {REASONS[asking][side].map((reason) => (
              <Button key={reason} variant="outline" fullWidth {...button(asking + reason)} onClick={() => change(asking, reason)}>
                {myReasonLabel(reason, side, say)}
              </Button>
            ))}
            <Button variant="outline" fullWidth {...button(asking)} onClick={() => change(asking)}>
              {say("Άλλος λόγος", "Another reason")}
            </Button>
            <Button variant="ghost" fullWidth disabled={working} onClick={() => setAsking(null)}>
              {say("Πίσω, δεν αλλάζω κάτι", "Back, change nothing")}
            </Button>
          </div>
        </fieldset>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
          {answers && (
            <>
              <Button icon={Check} {...button("accept")} onClick={() => change("accept")}>{say("Δέχομαι", "Accept")}</Button>
              <Button variant="outline" icon={X} disabled={working} onClick={() => { setResult(null); setAsking("decline"); }}>{say("Δεν μπορώ", "I can't")}</Button>
            </>
          )}
          {(saysDone || corrects) && (
            <Button icon={Check} {...button("happened")} onClick={() => change("happened")}>
              {corrects ? say("Κι όμως, έγινε", "It did happen") : say("Ναι, έγινε", "Yes, it was done")}
            </Button>
          )}
          {(saysDone && started) || objects ? (
            <Button variant={objects ? "ghost" : "outline"} size={objects ? "sm" : "md"} disabled={working} onClick={() => { setResult(null); setAsking("not_happened"); }}>
              {objects ? say("Δεν έγινε ποτέ;", "It never happened?") : say("Όχι, δεν έγινε", "No, it was not")}
            </Button>
          ) : null}
          {cancels && (
            <Button variant="ghost" disabled={working} onClick={() => { setResult(null); setAsking("cancel"); }}>
              {status === "pending" ? say("Ακύρωση αιτήματος", "Cancel the request") : say("Ακύρωση ραντεβού", "Cancel the appointment")}
            </Button>
          )}
        </div>
      )}

      {result && <ActionResult ok={result.ok}>{result.text}</ActionResult>}
    </div>
  );
}
