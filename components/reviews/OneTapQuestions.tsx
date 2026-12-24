// =============================================================
// components/reviews/OneTapQuestions.tsx
// =============================================================
// Yes or no with one tap. A second tap on the same answer takes it back,
// and a question that is left alone is simply not counted.
// =============================================================

"use client";

import { QUESTIONS, type Answers } from "@/lib/review-facts";
import { useSay } from "@/lib/say";

export default function OneTapQuestions({ value, onChange, disabled }: {
  value:     Answers;
  onChange:  (answers: Answers) => void;
  disabled?: boolean;
}) {
  const say = useSay();
  return (
    <div role="group" aria-labelledby="one-tap-title" style={{ marginBottom: "1.25rem" }}>
      <p id="one-tap-title" style={{ margin: "0 0 0.375rem", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)" }}>
        {say("Με ένα πάτημα (προαιρετικά)", "With one tap (optional)")}
      </p>
      {QUESTIONS.map(({ key, ask }) => (
        <div key={key} role="group" aria-label={ask(say)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", padding: "0.25rem 0" }}>
          <span style={{ fontSize: "0.9375rem", color: "var(--color-text)" }}>{ask(say)}</span>
          <span style={{ display: "flex", gap: "0.375rem", flexShrink: 0 }}>
            {[true, false].map((answer) => {
              const on = value[key] === answer;
              return (
                <button
                  key={String(answer)}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() => onChange({ ...value, [key]: on ? null : answer })}
                  style={{
                    minWidth: "56px", minHeight: "40px", borderRadius: "99px", fontFamily: "inherit", fontSize: "0.875rem", fontWeight: 600,
                    cursor: disabled ? "default" : "pointer", border: `1.5px solid ${on ? "var(--color-primary)" : "var(--color-border-strong)"}`,
                    backgroundColor: on ? "var(--color-primary-fill, var(--color-primary-dark))" : "var(--color-bg-elevated)", color: on ? "#fff" : "var(--color-text)",
                  }}
                >
                  {answer ? say("Ναι", "Yes") : say("Όχι", "No")}
                </button>
              );
            })}
          </span>
        </div>
      ))}
      <p style={{ margin: "0.375rem 0 0", fontSize: "0.75rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say("Στο προφίλ φαίνονται μόνο τα σύνολα, από 3 απαντήσεις και πάνω, όχι τι απάντησες εσύ.", "The profile shows only totals, from 3 answers up, not what you answered.")}
      </p>
    </div>
  );
}
