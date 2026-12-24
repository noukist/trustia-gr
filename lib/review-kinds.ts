// =============================================================
// lib/review-kinds.ts
// =============================================================
// Where a review came from, in the words that everybody sees: the short
// badge, and one sentence on what we know and what we do not. The kind is
// set by the database (guard_review_columns, migration 140), never by the
// browser. The rules page, /reviews-policy, says the same at length.
// =============================================================

import type { Say } from "@/lib/say";

export type ReviewKind = "verified" | "invitation" | "founding" | "phone" | "user";

/** null: a review without a badge. New ones always have something behind them (140) */
export function reviewKind(type: string, say: Say): { badge: string; meaning: string } | null {
  switch (type) {
    case "verified": return {
      badge:   say("✓ Επαληθευμένη", "✓ Verified"),
      meaning: say("Κλείστηκε ραντεβού στο Trustia, ο επαγγελματίας το δέχτηκε και η ώρα του πέρασε.", "There was an appointment on Trustia, the professional accepted it and its time has passed."),
    };
    // A booking whose job the professional denies: both sides are told, nobody is judged
    case "denied": return {
      badge:   say("Από κράτηση, ο επαγγελματίας λέει ότι δεν έγινε δουλειά", "From a booking, the professional says there was no job"),
      meaning: say("Έγινε κράτηση στο Trustia. Για τη δουλειά οι δύο λένε άλλα, και δεν κρίνουμε ποιος έχει δίκιο.", "There was a booking on Trustia. The two disagree about the job, and we do not judge who is right."),
    };
    case "invitation": return {
      badge:   say("Προσκεκλημένη", "Invited"),
      meaning: say("Ο επαγγελματίας διάλεξε ποιον να ρωτήσει. Τη δουλειά δεν την ελέγξαμε.", "The professional chose whom to ask. We did not check the job."),
    };
    case "founding": return {
      badge:   say("Από τους πρώτους πελάτες", "From the first customers"),
      meaning: say("Ο επαγγελματίας διάλεξε ποιον να ρωτήσει. Η δουλειά έγινε πριν το Trustia και δεν την ελέγξαμε.", "The professional chose whom to ask. The job was done before Trustia and we did not check it."),
    };
    case "phone": return {
      badge:   say("Είδε το τηλέφωνο στο Trustia", "Saw the phone number on Trustia"),
      meaning: say("Ξέρουμε μόνο ότι είδε το τηλέφωνο εδώ. Αν έγινε δουλειά, δεν το ξέρουμε.", "We only know that they saw the number here. We do not know whether there was a job."),
    };
    default: return null;
  }
}

/** What to do first. A link or a QR code alone is not enough (migration 140) */
export const contactFirst = (say: Say) => say(
  "Για να γράψεις κριτική, άνοιξε πρώτα εδώ το τηλέφωνο του επαγγελματία. Αν κλείσατε ραντεβού, γράφεις μόλις περάσει.",
  "To write a review, open the professional's phone number here first. If you have an appointment, you can write once it has passed.");

/** The same, when they have already written once (migration 141) */
export const contactAgain = (say: Say) => say(
  "Για νέα κριτική, άνοιξε ξανά εδώ το τηλέφωνο του επαγγελματία. Αν κλείσατε νέο ραντεβού, γράφεις μόλις περάσει.",
  "To write a new review, open the professional's phone number here again. If you have a new appointment, you can write once it has passed.");

/** Another one within the month */
export const tooSoon = (say: Say) => say(
  "Έχεις γράψει πρόσφατα για αυτόν τον επαγγελματία. Μπορείς να διορθώσεις εκείνη την κριτική στο προφίλ του.",
  "You wrote about this professional recently. You can correct that review on their profile.");

/** After deleting a review: a new one waits (migration 140) */
export const waitAfterDelete = (say: Say, day?: string) => day
  ? say(`Έσβησες την κριτική σου. Νέα μπορείς να γράψεις από ${day}.`, `You deleted your review. You can write a new one from ${day}.`)
  : say("Έσβησες την κριτική σου πριν από λίγο καιρό. Νέα μπορείς να γράψεις αργότερα.", "You deleted your review a short while ago. You can write a new one later.");
