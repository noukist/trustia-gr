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
      meaning: say("Έγινε κράτηση στο Trustia, και δηλώθηκε ότι η δουλειά έγινε.", "There was a booking on Trustia, and the job was marked as done."),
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
      badge:   say("Από παλιό πελάτη, όπως δηλώνουν", "From an earlier customer, as both say"),
      meaning: say("Ο επαγγελματίας διάλεξε ποιον να ρωτήσει. Η δουλειά έγινε πριν το Trustia και δεν την ελέγξαμε.", "The professional chose whom to ask. The job was done before Trustia and we did not check it."),
    };
    case "phone": return {
      badge:   say("Είδε το τηλέφωνο στο Trustia", "Saw the phone number on Trustia"),
      meaning: say("Ξέρουμε μόνο ότι είδε το τηλέφωνο εδώ. Αν έγινε δουλειά, δεν το ξέρουμε.", "We only know that they saw the number here. We do not know whether there was a job."),
    };
    default: return null;
  }
}

/** What to do first, for somebody without a booking, a link or an opened number */
export const contactFirst = (say: Say) => say(
  "Κριτική γράφεις αφού κλείσεις ραντεβού ή ανοίξεις το τηλέφωνο του επαγγελματία εδώ. Αν σου έκανε δουλειά αλλιώς, ζήτα του έναν σύνδεσμο.",
  "You can write a review once you book or open the professional's phone number here. If they did a job for you some other way, ask them for a link.");
