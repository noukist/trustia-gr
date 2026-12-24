// =============================================================
// lib/stop-reasons.ts
// =============================================================
// Why a profile may be stopped. The same list is in the database
// (private.stop_reason, migration 155), which refuses anything else.
//
// "A customer is not happy" is not here: Trustia is not the middleman.
// That is what reviews and the public answer of the professional are for.
// "complaints" is for MANY people, and it is the only reason that the
// customers with an appointment hear about.
// =============================================================

import type { Say } from "@/lib/say";

export type StopReason = "danger" | "identity" | "false_info" | "fraud" | "abuse" | "complaints" | "fake_reviews" | "terms";

export const STOP_REASONS: Record<StopReason, { staff: string; person: (say: Say) => string }> = {
  danger:       { staff: "Κίνδυνος για κάποιον",               person: (say) => say("υπάρχει αναφορά για κίνδυνο", "there is a report of danger") },
  identity:     { staff: "Στοιχεία άλλου ανθρώπου",            person: (say) => say("δείχνει στοιχεία άλλου ανθρώπου", "it shows the details of another person") },
  false_info:   { staff: "Ψεύτικα στοιχεία ή άδεια",           person: (say) => say("γράφει κάτι που δεν ισχύει", "it says something that is not true") },
  fraud:        { staff: "Εξαπάτηση",                          person: (say) => say("αναφορές για εξαπάτηση", "reports of fraud") },
  abuse:        { staff: "Απειλές ή προσβολές",                person: (say) => say("απειλές ή προσβολές", "threats or insults") },
  complaints:   { staff: "Πολλά παράπονα από χρήστες",         person: (say) => say("πολλά παράπονα από χρήστες", "many complaints from users") },
  fake_reviews: { staff: "Ψεύτικες κριτικές",                  person: (say) => say("ψεύτικες κριτικές", "fake reviews") },
  terms:        { staff: "Άλλο που δεν επιτρέπουν οι όροι",     person: (say) => say("κάτι άλλο που δεν επιτρέπουν οι όροι χρήσης", "something else the terms of use do not allow") },
};
export const isStopReason = (value: unknown): value is StopReason => typeof value === "string" && Object.hasOwn(STOP_REASONS, value);
