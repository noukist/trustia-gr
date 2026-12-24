// =============================================================
// lib/first-reviews.ts
// =============================================================
// The first reviews of a new professional, from old customers
// (migration 140). The two sentences are also in consent_texts, word for
// word, because the database keeps which one was ticked and when. Never
// edit a text that people have ticked: add a new id, here and there.
// =============================================================

export const FIRST_REVIEW_TICKS = {
  professional: {
    id: "first-review-professional-1",
    el: "Ήταν πελάτης μου και δεν του έδωσα τίποτα για την κριτική.",
    en: "They were my customer and I gave them nothing for the review.",
  },
  customer: {
    id: "first-review-customer-1",
    el: "Μου έκανε δουλειά και γράφω τη δική μου γνώμη. Δεν πήρα τίποτα γι' αυτό, και δεν είμαι συγγενής, συνεργάτης ή ανταγωνιστής.",
    en: "They did a job for me and this is my own opinion. I got nothing for it, and I am not a relative, partner or competitor.",
  },
} as const;
