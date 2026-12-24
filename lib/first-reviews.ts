// =============================================================
// lib/first-reviews.ts
// =============================================================
// The first reviews of a new professional, from old customers
// (migration 140). The two sentences are also in consent_texts, word for
// word, because the database keeps which one stood beside the button and when it was pressed. Never
// edit a text that people have agreed to: add a new id, here and there.
// =============================================================

export const FIRST_REVIEW_WORDS = {
  professional: {
    id: "first-review-professional-1",
    el: "Με το κουμπί λες ότι ήταν πελάτης σου και ότι δεν του έδωσες τίποτα για την κριτική.",
    en: "By pressing the button you say that they were your customer and that you gave them nothing for the review.",
  },
  customer: {
    id: "first-review-customer-1",
    el: "Με τη δημοσίευση λες ότι σου έκανε δουλειά και ότι δεν πήρες τίποτα για την κριτική.",
    en: "By publishing you say that they did a job for you and that you got nothing for the review.",
  },
} as const;
