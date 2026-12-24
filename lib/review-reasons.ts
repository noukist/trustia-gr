// =============================================================
// lib/review-reasons.ts
// =============================================================
// Why a review may be taken down. The same four are in the database
// (staff_take_down_review, migration 105) and in the reviews policy.
// =============================================================

import type { Say } from "@/lib/say";

export type ReviewReason = "not_customer" | "inappropriate" | "personal_info" | "spam";

export const REVIEW_REASONS: Record<ReviewReason, { staff: string; author: (say: Say) => string }> = {
  not_customer:  { staff: "Η δουλειά δεν έγινε ποτέ",             author: (say) => say("δεν βρήκαμε ότι έγινε αυτή η δουλειά", "we found no sign that this job took place") },
  inappropriate: { staff: "Προσβλητικό ή ακατάλληλο κείμενο",     author: (say) => say("προσβλητικό ή ακατάλληλο κείμενο", "insulting or inappropriate wording") },
  personal_info: { staff: "Δείχνει προσωπικά στοιχεία",           author: (say) => say("δείχνει προσωπικά στοιχεία", "it shows personal details") },
  spam:          { staff: "Διαφήμιση ή spam",                     author: (say) => say("διαφήμιση ή spam", "advertising or spam") },
};
