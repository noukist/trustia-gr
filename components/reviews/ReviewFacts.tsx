// =============================================================
// components/reviews/ReviewFacts.tsx
// =============================================================
// What customers answered, as "9 of 10". Shown whole, good or bad, on
// the profile and in the dashboard. Nothing below 3 answers.
// =============================================================

import { factsOf, type ReviewFacts as Facts } from "@/lib/review-facts";
import type { Say } from "@/lib/say";

export default function ReviewFacts({ facts, say }: { facts: Facts | null | undefined; say: Say }) {
  const shown = factsOf(facts, say);
  if (shown.length === 0) return null;
  return (
    <div style={{ marginBottom: "1.25rem" }}>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))", gap: "0.75rem 1.5rem" }}>
        {shown.map((f) => (
          <div key={f.key}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", fontSize: "0.875rem", color: "var(--color-text)" }}>
              <dt>{f.label}</dt>
              <dd style={{ margin: 0, fontWeight: 700, whiteSpace: "nowrap" }}>{say(`${f.yes} από ${f.all}`, `${f.yes} of ${f.all}`)}</dd>
            </div>
            <div aria-hidden="true" style={{ marginTop: "0.375rem", height: "6px", borderRadius: "99px", backgroundColor: "var(--color-border)", overflow: "hidden" }}>
              <div style={{ width: `${(100 * f.yes) / f.all}%`, height: "100%", borderRadius: "99px", backgroundColor: "var(--color-primary)" }} />
            </div>
          </div>
        ))}
      </dl>
      <p style={{ margin: "0.75rem 0 0", fontSize: "0.75rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say("Από πελάτες με επαληθευμένη κριτική ή πρόσκληση.", "From customers with a verified or invited review.")}
      </p>
    </div>
  );
}
