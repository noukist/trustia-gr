// =============================================================
// components/reviews/DeleteReview.tsx
// =============================================================
// The author deletes their own review, with one question before it.
// A new one waits (migration 140), and that is said before, not after.
// =============================================================

"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useSay } from "@/lib/say";
import { createClient } from "@/lib/supabase/client";

const quiet = { background: "none", border: "none", padding: "0.5rem", fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer", textDecoration: "underline" } as const;

export default function DeleteReview({ reviewId, months }: {
  reviewId: string;
  /** For how long a new one waits (review_change_months, migration 181) */
  months: number;
}) {
  const say = useSay();
  const router = useRouter();
  const { count } = useFormat();
  const [step, setStep] = useState<"idle" | "sure" | "busy" | "error">("idle");

  async function remove() {
    setStep("busy");
    const { data, error } = await createClient().from("reviews").delete().eq("id", reviewId).select("id");
    if (error || !data?.length) {
      if (error) console.error("[DeleteReview]", error.message);
      return setStep("error");
    }
    router.refresh(); // the page then says from when a new one can be written
  }

  if (step === "idle") {
    return <button type="button" onClick={() => setStep("sure")} style={{ ...quiet, color: "var(--color-text-muted)" }}>{say("Διαγραφή κριτικής", "Delete the review")}</button>;
  }
  return (
    <div role="status" style={{ marginTop: "0.5rem", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)" }}>
      {step === "error"
        ? say("Δεν σβήστηκε. Δοκίμασε ξανά σε λίγο.", "It was not deleted. Try again in a moment.")
        : say(`Να σβηστεί για πάντα; Νέα θα μπορείς να γράψεις μετά από ${count(months, ["μήνα", "μήνες"], ["month", "months"])}.`, `Delete it for good? You can write a new one after ${count(months, ["μήνα", "μήνες"], ["month", "months"])}.`)}
      <div>
        <button type="button" onClick={remove} disabled={step === "busy"} aria-busy={step === "busy"} style={{ ...quiet, color: "var(--color-danger-text)" }}>{step === "busy" ? say("Σβήνεται…", "Deleting…") : say("Ναι, σβήσε την", "Yes, delete it")}</button>
        <button type="button" onClick={() => setStep("idle")} disabled={step === "busy"} style={{ ...quiet, color: "var(--color-text)" }}>{say("Όχι, κράτα την", "No, keep it")}</button>
      </div>
    </div>
  );
}
