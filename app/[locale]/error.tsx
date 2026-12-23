// =============================================================
// app/[locale]/error.tsx
// =============================================================
// Shown instead of a page that failed. Says so plainly and offers to
// try again. The header and footer stay in place.
// =============================================================

"use client"; // error boundaries must be client components

import { useEffect } from "react";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";

export default function PageError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  const say = useSay();
  useEffect(() => { console.error(error); }, [error]);

  return (
    <div role="alert" style={{ minHeight: "60vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0.75rem", padding: "3rem 1.5rem", textAlign: "center" }}>
      <h1 style={{ fontSize: "clamp(1.375rem, 4vw, 2rem)", fontWeight: 800, color: "var(--color-text)", margin: 0 }}>
        {say("Κάτι δεν πήγε καλά", "Something went wrong")}
      </h1>
      <p style={{ color: "var(--color-text-muted)", margin: "0 0 0.75rem", maxWidth: "400px", lineHeight: 1.6 }}>
        {say("Το λάθος είναι δικό μας. Δοκίμασε ξανά, και αν επιμένει, γράψε μας.", "This one is on us. Try again, and if it keeps happening, write to us.")}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", justifyContent: "center" }}>
        <Button onClick={() => unstable_retry()}>{say("Δοκίμασε ξανά", "Try again")}</Button>
        <Button href="/contact" variant="outline">{say("Γράψε μας", "Write to us")}</Button>
      </div>
    </div>
  );
}
