// =============================================================
// lib/bookings.ts
// =============================================================
// What every screen about a booking needs to know: the colours of the
// statuses, the reasons, and times in Greece whatever the zone of the
// server or the phone. Works on the server and in the browser.
//
// The rules themselves (who may do what, and when) are in the database:
// booking_action() in migration 031. Here we only decide what to show.
// =============================================================

import { nowInGreece } from "@/lib/open-today";
import type { Say } from "@/lib/say";
import { formatter } from "@/lib/format";

export type BookingSide   = "customer" | "professional";
export type BookingAction = "accept" | "decline" | "cancel" | "happened" | "not_happened";

/** Another time that one side proposed and that still waits for an answer */
export interface Proposal { proposed_by: BookingSide | null; proposed_date: string | null; proposed_start: string | null }

/** Badge colours: always dark text on a light tint of the same colour */
export const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  pending:   { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)" },
  confirmed: { bg: "var(--color-success-bg)", color: "var(--color-success-text)" },
  completed: { bg: "var(--color-primary-bg)", color: "var(--color-primary-text)" },
  declined:  { bg: "var(--color-danger-bg)", color: "var(--color-danger-text)" },
  cancelled: { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)" },
  no_show:   { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)" },
  expired:   { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)" },
};

export function statusLabel(status: string, say: Say): string {
  switch (status) {
    case "pending":   return say("Περιμένει απάντηση", "Waiting for an answer");
    case "confirmed": return say("Κλεισμένο", "Booked");
    case "completed": return say("Έγινε", "Done");
    case "declined":  return say("Δεν έγινε δεκτό", "Not accepted");
    case "cancelled": return say("Ακυρώθηκε", "Cancelled");
    case "no_show":   return say("Δεν έγινε", "Did not happen");
    case "expired":   return say("Έκλεισε χωρίς απάντηση", "Closed, no answer");
    default:          return status;
  }
}

/** The same codes as in booking_action(). Written so that either side can read them */
export function reasonLabel(reason: string | null, say: Say): string | null {
  switch (reason) {
    case "busy":                return say("Δεν υπάρχει χρόνος τότε", "Not free at that time");
    case "far":                 return say("Η περιοχή είναι μακριά", "The area is too far");
    case "other_work":          return say("Δεν κάνει αυτή τη δουλειά", "Does not do this kind of work");
    case "urgent":              return say("Κάτι έτυχε", "Something came up");
    case "found_other":         return say("Βρέθηκε κάποιος άλλος", "Someone else was found");
    case "changed_mind":        return say("Δεν χρειάζεται πια", "No longer needed");
    case "customer_absent":     return say("Ο πελάτης δεν ήταν εκεί", "The customer was not there");
    case "professional_absent": return say("Ο επαγγελματίας δεν ήρθε", "The professional did not come");
    case "postponed":           return say("Αναβλήθηκε", "It was postponed");
    default:                    return null;
  }
}

/** The same reasons on the buttons, in the words of the one who presses */
export function myReasonLabel(reason: string, side: BookingSide, say: Say): string | null {
  const mine = side === "professional";
  switch (reason) {
    case "busy":                return say("Δεν έχω χρόνο τότε", "I'm not free at that time");
    case "far":                 return say("Είναι μακριά για μένα", "It is too far for me");
    case "other_work":          return say("Δεν κάνω αυτή τη δουλειά", "I don't do this kind of work");
    case "found_other":         return say("Βρήκα κάποιον άλλον", "I found someone else");
    case "changed_mind":        return say("Δεν το χρειάζομαι πια", "I no longer need it");
    case "customer_absent":     return mine ? reasonLabel(reason, say) : say("Εγώ δεν ήμουν εκεί", "I was not there");
    case "professional_absent": return mine ? say("Δεν μπόρεσα να πάω", "I could not go") : reasonLabel(reason, say);
    default:                    return reasonLabel(reason, say);
  }
}

/** What the customer reads after a "no". The same sentences as private.decline_reply() (migration 116) */
export function declineReply(reason: string | null, say: Say): string {
  const thanks = say("Ευχαριστώ για το αίτημα.", "Thank you for your request.");
  switch (reason) {
    case "busy":       return `${thanks} ${say("Δεν έχω ελεύθερο χρόνο τότε.", "I have no free time then.")}`;
    case "far":        return `${thanks} ${say("Η περιοχή σου είναι μακριά για μένα.", "Your area is too far for me.")}`;
    case "other_work": return `${thanks} ${say("Αυτή τη δουλειά δεν την κάνω.", "I don't do this kind of work.")}`;
    default:           return `${thanks} ${say("Αυτή τη φορά δεν μπορώ να το αναλάβω.", "I can't take it on this time.")}`;
  }
}

/** Which reasons each side can choose from, for each action that asks for one */
export const REASONS: Record<"decline" | "cancel" | "not_happened", Record<BookingSide, string[]>> = {
  decline:      { customer: [], professional: ["busy", "far", "other_work"] },
  cancel:       { customer: ["changed_mind", "found_other", "urgent"], professional: ["urgent", "busy"] },
  not_happened: { customer: ["professional_absent", "customer_absent", "postponed"], professional: ["customer_absent", "professional_absent", "postponed"] },
};

/** Has the hour come? Without an hour, the day has to pass */
export function hasStarted(date: string, startTime: string | null): boolean {
  const now = nowInGreece();
  return `${now.date} ${now.time}` >= `${date} ${startTime ?? "23:59:00"}`;
}

/**
 * Booked, the day is long past, and nobody said whether it was done. We asked
 * twice and will not ask again (run_booking_clock stops after 7 days). Only
 * the look changes: an answer, and with it a review, stays possible.
 */
export function isForgotten(b: { status: string; booking_date: string }): boolean {
  const weekAgo = new Date(new Date(`${nowInGreece().date}T12:00:00Z`).getTime() - 8 * 86_400_000).toISOString().slice(0, 10);
  return b.status === "confirmed" && b.booking_date.slice(0, 10) <= weekAgo;
}

/** The badge of a booking: its words and its colours */
export function badgeOf(b: { status: string; booking_date: string }, say: Say): { label: string; bg: string; color: string } {
  if (isForgotten(b)) return { label: say("Πέρασε, δεν ξέρουμε αν έγινε", "Past, we don't know if it was done"), ...STATUS_STYLE.expired };
  return { label: statusLabel(b.status, say), ...(STATUS_STYLE[b.status] ?? STATUS_STYLE.pending) };
}

/**
 * Asked in the evening or at night for before noon of the coming morning.
 * Reminders sleep from 22:00 to 8:00, so the answer may come too late.
 */
export function mayBeSeenTooLate(date: string, startTime: string | null, now = nowInGreece()): boolean {
  if (!date || (now.time >= "08:00:00" && now.time < "21:00:00")) return false;
  const morning = now.time < "08:00:00" ? now.date
    : new Date(new Date(`${now.date}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  return date < morning || (date === morning && (startTime ?? "00:00") < "12:00");
}

/** On the day itself "it was done" is allowed for a booking without an hour */
export function canSayHappened(date: string, startTime: string | null): boolean {
  return hasStarted(date, startTime) || (!startTime && nowInGreece().date >= date);
}

/**
 * May the customer write a review of this booking? The same rule as
 * my_booking_to_review() in the database (migration 140): accepted, and its
 * time has come. On the day itself, without an hour, once the professional says it was done.
 */
export function canReview(b: { status: string; booking_date: string; start_time: string | null; customer_happened: boolean | null; professional_happened?: boolean | null }): boolean {
  return ["confirmed", "completed", "no_show"].includes(b.status)
    && (hasStarted(b.booking_date, b.start_time) || !!b.professional_happened || (b.status === "completed" && !b.customer_happened));
}

/** "Τρίτη 12 Ιανουαρίου", from a plain date */
export function dayLabel(date: string, en: boolean): string {
  return formatter(en).weekday(date.slice(0, 10));
}

/** "Τρίτη 12 Ιανουαρίου, 10:00", or only the day */
export function timeLabel(date: string, start: string | null, en: boolean, arrival: number | null = null): string {
  if (!start) return dayLabel(date, en);
  return `${dayLabel(date, en)}, ${start.slice(0, 5)}${arrival ? (en ? " to " : " με ") + arrivalEnd(start, arrival) : ""}`;
}

/** 16:00 and 120 minutes: "18:00". Never past midnight, as in write_arrival() of migration 132 */
export function arrivalEnd(start: string, minutes: number): string {
  const [h, m] = start.split(":").map(Number);
  const end = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** The hour of a booking: "16:00 – 17:00", or "Άφιξη 16:00 με 18:00" for trades whose jobs run over */
export function hourText(b: { start_time: string | null; end_time: string | null; arrival_minutes: number | null }, say: Say): string {
  if (!b.start_time) return "";
  const start = b.start_time.slice(0, 5);
  if (b.arrival_minutes) {
    const end = arrivalEnd(start, b.arrival_minutes);
    return say(`Άφιξη ${start} με ${end}`, `Arrival ${start} to ${end}`);
  }
  return start + (b.end_time ? ` – ${b.end_time.slice(0, 5)}` : "");
}

/** Should the professional have been there by now? Before that nobody can say "it did not happen" */
export function arrivalOver(b: { booking_date: string; start_time: string | null; arrival_minutes: number | null }): boolean {
  return hasStarted(b.booking_date, b.start_time && b.arrival_minutes ? `${arrivalEnd(b.start_time, b.arrival_minutes)}:00` : b.start_time);
}

/** The price of a service. null: by agreement. 0: free */
export function priceText(price: number | null, say: Say): string {
  if (price === null) return say("Κατόπιν συνεννόησης", "By agreement");
  return Number(price) === 0 ? say("Δωρεάν", "Free") : formatter(say("el", "en") === "en").price(price);
}

/** The total of several services, some of them perhaps without a price */
export function totalText(services: { price: number | null }[], say: Say): string {
  const known = services.filter((s) => s.price !== null);
  if (known.length === 0) return priceText(null, say);
  const sum = priceText(known.reduce((total, s) => total + Number(s.price), 0), say);
  return known.length === services.length ? sum : `${sum} + ${say("κατόπιν συνεννόησης", "by agreement")}`;
}

/** "Τρίτη 12 Ιανουαρίου, 10:00", for a moment such as the deadline */
export function momentLabel(iso: string, en: boolean): string {
  return `${formatter(en).weekday(iso)}, ${formatter(en).time(iso)}`;
}

/** A date and an hour in Greece as a real moment. Knows summer and winter time */
export function greekTime(date: string, time: string): Date {
  const asUtc = new Date(`${date.slice(0, 10)}T${time.slice(0, 5)}:00Z`).getTime();
  const ahead = (moment: number) => {
    const there = nowInGreece(new Date(moment));
    return new Date(`${there.date}T${there.time}Z`).getTime() - moment;
  };
  // Twice: in the nights when the clocks change, the first answer can be from the other side of the change
  return new Date(asUtc - ahead(asUtc - ahead(asUtc)));
}
