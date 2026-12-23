// =============================================================
// components/reviews/ReviewWeights.tsx
// =============================================================
// Lets the visitor see for themselves how three reviews make one
// rating: change the stars and the bars and the result follow.
// The weights are the database's own (migration 022: 2, 1 and 0.5,
// update of rating_avg in migration 001). Change them together.
// =============================================================

"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { useLocale } from "next-intl";

const KINDS = [
  { id: "verified",   weight: 2,   el: "Επαληθευμένη",  en: "Verified",      start: 5, elNote: "μετράει διπλά",    enNote: "counts double" },
  { id: "invitation", weight: 1,   el: "Με πρόσκληση",  en: "By invitation", start: 4, elNote: "μετράει μία φορά", enNote: "counts once" },
  { id: "user",       weight: 0.5, el: "Χωρίς σήμα",    en: "No badge",      start: 1, elNote: "μετράει μισή",     enNote: "counts half" },
] as const;
const TOTAL = KINDS.reduce((sum, k) => sum + k.weight, 0);

export default function ReviewWeights() {
  const locale = useLocale();
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const [stars, setStars] = useState<number[]>(KINDS.map((k) => k.start));

  const rating = KINDS.reduce((sum, k, i) => sum + k.weight * stars[i], 0) / TOTAL;
  const plain  = stars.reduce((a, b) => a + b, 0) / stars.length;
  const write  = (n: number) => n.toLocaleString(locale === "en" ? "en-GB" : "el-GR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <section className="weights" aria-label={say("Δοκίμασε πώς βγαίνει η βαθμολογία", "Try how the rating is made")}>
      <div className="weights-rows">
        {KINDS.map((kind, i) => (
          <fieldset key={kind.id}>
            <legend>{locale === "en" ? kind.en : kind.el}<small>{locale === "en" ? kind.enNote : kind.elNote}</small></legend>
            <div className="weights-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-pressed={stars[i] === n} aria-label={say(`${n} από 5 αστέρια`, `${n} of 5 stars`)} data-on={n <= stars[i]}
                  onClick={() => setStars((all) => all.map((s, j) => (j === i ? n : s)))}>
                  <Star size={26} aria-hidden />
                </button>
              ))}
            </div>
            {/* The bar's length is the share of this review in the result */}
            <div className="weights-bar" style={{ width: `${(kind.weight / 2) * 100}%` }}><span style={{ transform: `scaleX(${stars[i] / 5})` }} /></div>
          </fieldset>
        ))}
      </div>
      <div className="weights-result" aria-live="polite">
        <strong>{write(rating)}</strong>
        <p>{say("Η βαθμολογία στο προφίλ", "The rating on the profile")}</p>
        <p className="weights-plain">{say(`Αν όλες μετρούσαν το ίδιο, θα ήταν ${write(plain)}.`, `If all counted the same, it would be ${write(plain)}.`)}</p>
      </div>
    </section>
  );
}
