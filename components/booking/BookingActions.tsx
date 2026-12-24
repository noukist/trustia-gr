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

import { useRef, useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { CalendarClock, Check, CircleAlert, X } from "lucide-react";
import Button from "@/components/ui/Button";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { useSay, type Say } from "@/lib/say";
import { Link } from "@/i18n/navigation";
import { REASONS, arrivalOver, declineReply, momentLabel, myReasonLabel, timeLabel, type BookingAction, type BookingSide, type Proposal } from "@/lib/bookings";
import { answerTime, changeBooking, playAnswer, playOtherTime, proposeTime, type BookingError } from "@/app/actions/booking";
import OtherTimeForm, { type TimedBooking } from "./OtherTimeForm";

export function bookingErrorText(error: BookingError, say: Say): string {
  switch (error) {
    case "signed_out":        return say("Η σύνδεσή σου έληξε. Συνδέσου ξανά και δοκίμασε πάλι.", "You were signed out. Sign in and try again.");
    case "not_yours":         return say("Αυτό δεν μπορείς να το αλλάξεις εσύ.", "You cannot change this.");
    case "changed_meanwhile": return say("Κάτι άλλαξε στο μεταξύ. Βλέπεις τώρα την τωρινή κατάσταση.", "Something changed meanwhile. You now see how things stand.");
    case "too_early":         return say("Δεν ήρθε ακόμα η ώρα του ραντεβού.", "The appointment has not started yet.");
    case "too_late":          return say("Η ώρα του ραντεβού πέρασε, οπότε αυτό δεν γίνεται πια.", "The time of the appointment has passed, so this is no longer possible.");
    case "slot_taken":        return say("Αυτή η ώρα μόλις πιάστηκε. Διάλεξε άλλη.", "This hour has just been taken. Choose another one.");
    case "same_time":         return say("Αυτή είναι ήδη η ώρα του ραντεβού. Διάλεξε άλλη.", "This is already the time of the appointment. Choose another one.");
    case "past_time":         return say("Αυτή η ώρα πέρασε. Διάλεξε άλλη.", "This time has passed. Choose another one.");
    case "too_far":           return say("Διάλεξε μέρα μέσα στον επόμενο χρόνο.", "Choose a day within the next year.");
    case "outside_hours":     return say("Δεν γίνεται εκείνη την ώρα. Διάλεξε άλλη.", "Not possible at that time. Choose another one.");
    case "not_for_you":       return say("Δεν μπορείς να στείλεις αίτημα εδώ. Διάλεξε κάποιον άλλο.", "You cannot send a request here. Choose somebody else.");
    case "too_many":          return say("Η ώρα άλλαξε πολλές φορές. Καλύτερα μιλήστε στο τηλέφωνο.", "The time has changed many times. Better talk on the phone.");
    case "bad_phone":         return say("Το τηλέφωνο δεν είναι σωστό.", "The phone number is not valid.");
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
  /** Day, hour and open proposal, as they are on the screen */
  booking:   TimedBooking & Proposal & { response_deadline: string | null };
  /** Demo: nobody is behind this professional, the customer plays the answer */
  playable?: boolean;
}

export default function BookingActions(props: BookingActionsProps) {
  const { bookingId, side, status, started, canSayDone, answered, booking, playable } = props;
  const say = useSay();
  const en  = useLocale() === "en";
  const [working, startWork] = useTransition();
  const [pressed, setPressed] = useState("");                                // which button shows the spinner
  const [asking,  setAsking]  = useState<keyof typeof REASONS | null>(null); // whose reasons are open
  const [moving,  setMoving]  = useState(false);                             // the form for another time is open
  const [result,  setResult]  = useState<{ ok: boolean; text: string } | null>(null);

  // Every answer changes the buttons
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, `${status} ${asking} ${moving} ${result?.text}`, !working);

  function press(name: string, work: () => ReturnType<typeof changeBooking>, success: string) {
    setPressed(name);
    setResult(null);
    startWork(async () => {
      // A lost connection throws instead of answering
      const answer = await work().catch(() => ({ ok: false as const, error: "failed" as const }));
      setResult(answer.ok ? { ok: true, text: success } : { ok: false, text: bookingErrorText(answer.error, say) });
      if (answer.ok) { setAsking(null); setMoving(false); }
    });
  }
  const change = (action: BookingAction, reason: string | null = null) =>
    press(action + (reason ?? ""), () => changeBooking(bookingId, action, reason), doneText(action, side, say));
  const button = (name: string) => ({ loading: working && pressed === name, disabled: working });

  // ── Which buttons this side has now ──
  const isPro     = side === "professional";
  const answers   = isPro && status === "pending";
  const plays     = !!playable && !isPro && status === "pending";
  // The customer has ReviewButton for "it was done", so only the professional notes it here
  const mayAnswer = canSayDone && answered === null && status === "confirmed";
  const saysDone  = mayAnswer && isPro;
  // The customer may correct "it did not happen", or object to "it was done"
  const corrects  = !isPro && status === "no_show";
  const objects   = !isPro && status === "completed" && answered === null;
  const cancels   = (status === "confirmed" && !started) || (status === "pending" && !isPro);
  // ── Another time ──
  const open       = status === "pending" || status === "confirmed";
  const proposed   = open && booking.proposed_by && booking.proposed_date
    ? { date: booking.proposed_date, start: booking.proposed_start, mine: booking.proposed_by === side } : null;
  const offer      = proposed ? timeLabel(proposed.date, proposed.start, en, booking.arrival_minutes) : "";
  const moves      = open && !started;
  const reply      = (yes: boolean) => proposed && press(yes ? "time-yes" : "time-no", () => answerTime(bookingId, yes, proposed.date, proposed.start),
    yes ? say(`Κλείστηκε: ${offer}. Ειδοποιήσαμε την άλλη πλευρά.`, `Booked: ${offer}. We told the other side.`)
        : say("Εντάξει, το ραντεβού μένει όπως ήταν.", "All right, the appointment stays as it was."));
  const accept     = () => press("accept", () => answerTime(bookingId, true, booking.booking_date, booking.start_time), doneText("accept", side, say));
  const openMoving = () => { setResult(null); setAsking(null); setMoving(true); };

  if (!answers && !plays && !mayAnswer && !corrects && !objects && !cancels && !moves && !result) return null;

  return (
    <div ref={box} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      {/* ── The open proposal ── */}
      {proposed && !asking && !moving && (
        <div style={{ padding: "0.875rem 1rem", borderRadius: "10px", border: "1.5px solid var(--color-accent)", backgroundColor: "var(--color-accent-bg)", fontSize: "0.9375rem", lineHeight: 1.5, color: "var(--color-text)" }}>
          <p style={{ margin: 0 }}>
            {proposed.mine ? say("Πρότεινες:", "You proposed:") : say("Νέα πρόταση:", "New proposal:")} <strong>{offer}</strong>
          </p>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {booking.response_deadline && <>{proposed.mine ? say("Απάντηση έως:", "Answer by:") : say("Απάντησε έως:", "Answer by:")} {momentLabel(booking.response_deadline, en)}. </>}
            {status === "confirmed" && say("Μέχρι τότε ισχύει το ραντεβού που έχετε.", "Until then the appointment you have stands.")}
          </p>
          {!proposed.mine && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.75rem" }}>
              <Button icon={Check} {...button("time-yes")} onClick={() => reply(true)}>{say("Ναι, με βολεύει", "Yes, that suits me")}</Button>
              {status === "confirmed" && <Button variant="outline" {...button("time-no")} onClick={() => reply(false)}>{say("Όχι, ας μείνει όπως ήταν", "No, leave it as it was")}</Button>}
            </div>
          )}
          {proposed.mine && isPro && status === "pending" && (
            <div style={{ marginTop: "0.625rem" }}>
              <Button size="sm" variant="ghost" {...button("accept")} onClick={accept}>{say("Μπορώ τελικά στην αρχική ώρα", "I can do the first time after all")}</Button>
            </div>
          )}
          {/* Demo: nobody is behind the profile, so the customer answers for them */}
          {proposed.mine && !!playable && !isPro && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem", fontSize: "0.8125rem" }}>
              <span>{say("Demo, διάλεξε εσύ την απάντηση:", "Demo, choose the answer yourself:")}</span>
              <Button size="sm" {...button("play-time-yes")} onClick={() => press("play-time-yes", () => playOtherTime(bookingId, "yes"), say("Δέχτηκε τη νέα ώρα.", "The new time was accepted."))}>{say("Δέχεται", "Accepts")}</Button>
              <Button size="sm" variant="outline" {...button("play-time-no")} onClick={() => press("play-time-no", () => playOtherTime(bookingId, "no"), say("Δεν μπορεί. Το ραντεβού μένει όπως ήταν.", "Not possible. The appointment stays as it was."))}>{say("Αρνείται", "Declines")}</Button>
            </div>
          )}
        </div>
      )}

      {plays && !proposed && !asking && !moving && (
        <div style={{ padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-accent-bg)" }}>
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)" }}>
            <strong>{say("Είμαστε ακόμα σε demo, σύντομα κοντά σας!", "We are still a demo. The real thing is coming soon!")}</strong>{" "}
            {say("Το προφίλ είναι φανταστικό και δεν θα απαντήσει κανείς. Διάλεξε εσύ την απάντηση, για να δεις τι γίνεται.", "This profile is made up and nobody will answer. Choose the answer yourself to see what happens.")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button size="sm" {...button("play-yes")} onClick={() => press("play-yes", () => playAnswer(bookingId, true), say("Δέχτηκε. Το ραντεβού κλείστηκε.", "Accepted. The appointment is booked."))}>{say("Δέχεται", "Accepts")}</Button>
            <Button size="sm" variant="outline" {...button("play-no")} onClick={() => press("play-no", () => playAnswer(bookingId, false), say("Δεν μπορεί εκείνη την ημέρα.", "Not available that day."))}>{say("Αρνείται", "Declines")}</Button>
            <Button size="sm" variant="outline" {...button("play-time")} onClick={() => press("play-time", () => playOtherTime(bookingId, "propose"), say("Πρότεινε άλλη ώρα. Η σειρά σου.", "Another time was proposed. Your turn."))}>{say("Προτείνει άλλη ώρα", "Proposes another time")}</Button>
          </div>
        </div>
      )}

      {moving && moves ? (
        <OtherTimeForm
          booking={booking} side={side} booked={status === "confirmed"} working={working}
          onBack={() => { setMoving(false); setResult(null); }}
          onSend={(date, start) => press("propose", () => proposeTime(bookingId, date, start),
            say(`Στάλθηκε: ${timeLabel(date, start, false, booking.arrival_minutes)}. Θα σε ειδοποιήσουμε μόλις έρθει απάντηση.`, `Sent: ${timeLabel(date, start, true, booking.arrival_minutes)}. We will let you know when an answer comes.`))}
        />
      ) : asking ? (
        // ── The reasons ──
        <fieldset tabIndex={-1} data-focus-first style={{ border: "1.5px solid var(--color-border)", borderRadius: "12px", padding: "0.875rem 1rem", margin: 0, minWidth: 0 }}>
          <legend style={{ padding: "0 0.375rem", fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text)" }}>
            {asking === "cancel" ? say("Γιατί ακυρώνεις;", "Why are you cancelling?")
              : asking === "decline" ? say("Γιατί δεν μπορείς;", "Why not?")
              : say("Τι έγινε;", "What happened?")}
          </legend>
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {asking === "decline" ? say("Διάλεξε, και ο πελάτης παίρνει έτοιμη, ευγενική απάντηση.", "Choose, and the customer gets a ready, polite answer.")
              : isPro ? say("Μόλις διαλέξεις, το μαθαίνει ο πελάτης.", "Once you choose, the customer is told.")
                   : say("Μόλις διαλέξεις, το μαθαίνει ο επαγγελματίας.", "Once you choose, the professional is told.")}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {/* A "no" to this hour may be a "yes" to another: offered first, before the job is lost */}
            {asking === "decline" && moves && (
              <Button fullWidth icon={CalendarClock} disabled={working} onClick={openMoving}>
                {say("Μπορώ άλλη μέρα ή ώρα", "I can on another day or time")}
              </Button>
            )}
            {[...REASONS[asking][side], null].map((reason) => (
              <Button key={reason ?? "none"} variant="outline" fullWidth {...button(asking + (reason ?? ""))} onClick={() => change(asking, reason)}>
                {asking !== "decline" ? (reason ? myReasonLabel(reason, side, say) : say("Άλλος λόγος", "Another reason")) : (
                  <span style={{ display: "block", padding: "0.25rem 0", whiteSpace: "normal" }}>
                    <span style={{ display: "block" }}>{reason ? myReasonLabel(reason, side, say) : say("Άλλος λόγος", "Another reason")}</span>
                    <span style={{ display: "block", fontSize: "0.8125rem", fontWeight: 400, lineHeight: 1.45, color: "var(--color-text-muted)" }}>{declineReply(reason, say)}</span>
                  </span>
                )}
              </Button>
            ))}
            <Button variant="ghost" fullWidth disabled={working} onClick={() => setAsking(null)}>
              {say("Πίσω, δεν αλλάζω κάτι", "Back, change nothing")}
            </Button>
          </div>
        </fieldset>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
          {answers && (
            <>
              {!proposed && <Button icon={Check} {...button("accept")} onClick={accept}>{say("Δέχομαι", "Accept")}</Button>}
              <Button variant="outline" icon={X} disabled={working} onClick={() => { setResult(null); setAsking("decline"); }}>{say("Δεν μπορώ", "I can't")}</Button>
            </>
          )}
          {(saysDone || corrects) && (
            <Button icon={Check} {...button("happened")} onClick={() => change("happened")}>
              {corrects ? say("Κι όμως, έγινε", "It did happen") : say("Η δουλειά έγινε", "The job was done")}
            </Button>
          )}
          {(mayAnswer && arrivalOver(booking)) || objects ? (
            <Button variant="ghost" size={objects ? "sm" : "md"} disabled={working} onClick={() => { setResult(null); setAsking("not_happened"); }}>
              {objects ? say("Δεν έγινε ποτέ;", "It never happened?") : say("Η δουλειά δεν έγινε", "The job was not done")}
            </Button>
          ) : null}
          {moves && (
            <Button variant={answers ? "outline" : "ghost"} icon={CalendarClock} disabled={working} onClick={openMoving}>
              {answers && !proposed ? say("Μπορώ άλλη ώρα", "I can do another time") : say("Άλλη ώρα", "Another time")}
            </Button>
          )}
          {cancels && (
            <Button variant="ghost" disabled={working} onClick={() => { setResult(null); setAsking("cancel"); }}>
              {status === "pending" ? say("Ακύρωση αιτήματος", "Cancel the request") : say("Ακύρωση ραντεβού", "Cancel the appointment")}
            </Button>
          )}
        </div>
      )}

      {result && <div tabIndex={-1} data-focus-first={asking || moving ? undefined : true}><ActionResult ok={result.ok}>{result.text}</ActionResult></div>}
      {/* Requests from far away usually mean that the areas are not set */}
      {result?.ok && pressed === "declinefar" && (
        <Link href="/dashboard?tab=areas" style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary-text)" }}>
          {say("Διάλεξε τις περιοχές σου, για να έρχονται λιγότερα από μακριά", "Choose your areas, so that fewer come from far away")}
        </Link>
      )}
    </div>
  );
}
