// =============================================================
// components/admin/ConfirmButton.tsx
// =============================================================
// A button that asks once more in its own place before it does
// something that takes rights away or hides someone. The answer of a
// failed action appears under it.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import Button, { type ButtonVariant } from "@/components/ui/Button";
import type { StaffResult } from "@/app/actions/staff";

export default function ConfirmButton({ children, question, yes, action, onDone, variant = "outline", label }: {
  children: React.ReactNode;
  /** Without it, the action runs at the first press */
  question?: string;
  yes?:      string;
  action:    () => Promise<StaffResult>;
  onDone?:   () => void;
  variant?:  ButtonVariant;
  /** For screen readers, when the text alone does not say who it is about */
  label?:    string;
}) {
  const [asking, setAsking]  = useState(false);
  const [error,  setError]   = useState<string | null>(null);
  const [busy,   startTrans] = useTransition();

  function run() {
    setError(null);
    startTrans(async () => {
      const result = await action().catch((): StaffResult => ({ ok: false, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
      setAsking(false);
      if (result.ok) onDone?.();
      else setError(result.message);
    });
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: "0.375rem", whiteSpace: "normal" }}>
      {asking ? (
        <span role="group" aria-label={question} style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ fontSize: "0.8125rem", lineHeight: 1.4 }}>{question}</span>
          <Button size="sm" loading={busy} onClick={run} autoFocus>{yes ?? "Ναι"}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>Άκυρο</Button>
        </span>
      ) : (
        <Button size="sm" variant={variant} loading={busy} aria-label={label} onClick={() => (question ? setAsking(true) : run())}>{children}</Button>
      )}
      {error && <span role="alert" style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</span>}
    </span>
  );
}
