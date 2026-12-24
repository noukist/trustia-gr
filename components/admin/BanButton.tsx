// =============================================================
// components/admin/BanButton.tsx
// =============================================================
// Bans a professional. Asks for the reason, which the professional reads
// together with a way to object (migration 155). If jobs are already booked, it first says how
// many and lets staff choose: cancel them and tell the customers, or
// let them stand. Open requests always close, because a banned
// professional cannot answer them (migrations 130 and 131).
// =============================================================

"use client";

import { useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import StopForm, { missingWhy, type Why } from "@/components/admin/StopForm";
import { comingJobs, setProfessionalStatus, type StaffResult } from "@/app/actions/staff";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function BanButton({ id, name }: { id: string; name: string }) {
  const [coming, setComing] = useState<{ jobs: number; requests: number } | null>(null);
  const [why,    setWhy]    = useState<Why>({ reason: "", note: "" });
  const [error,  setError]  = useState<string | null>(null);
  const [pressed, setPressed] = useState("");
  const [busy, startTrans] = useTransition();

  function run(button: string, work: () => Promise<StaffResult>) {
    setError(null);
    setPressed(button);
    startTrans(async () => {
      const result = await work().catch((): StaffResult => ({ ok: false, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
      if (!result.ok) setError(result.message);
    });
  }
  const look = () => run("look", async () => {
    const answer = await comingJobs(id);
    if (answer.ok) setComing(answer);
    return answer;
  });
  const ban = (cancelJobs: boolean) => run(cancelJobs ? "cancel" : "keep", async () => {
    const missing = missingWhy(why);
    if (missing || !why.reason) return { ok: false, message: missing ?? "" };
    const answer = await setProfessionalStatus(id, "banned", { cancelJobs, reason: why.reason, note: why.note });
    if (answer.ok) setComing(null);
    return answer;
  });
  const state = (button: string) => ({ size: "sm" as const, disabled: busy, loading: busy && pressed === button });

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: "0.375rem", whiteSpace: "normal" }}>
      {coming ? (
        <span role="group" aria-label={`Αποκλεισμός: ${name}`} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "0.5rem", width: "min(20rem, 72vw)", fontSize: "0.8125rem", lineHeight: 1.45 }}>
          <span>
            Θα κρυφτεί από το site.
            {coming.requests > 0 && ` ${count(coming.requests, "αίτημα που περιμένει κλείνει", "αιτήματα που περιμένουν κλείνουν")} και οι πελάτες ειδοποιούνται.`}
            {coming.jobs > 0 && <strong> Έχει {count(coming.jobs, "κλεισμένο ραντεβού", "κλεισμένα ραντεβού")}.</strong>}
          </span>
          <StopForm why={why} onChange={setWhy} disabled={busy} />
          {coming.jobs > 0 ? (
            <>
              <Button {...state("cancel")} onClick={() => ban(true)}>Απόκλεισε και ακύρωσέ τα</Button>
              <Button {...state("keep")} variant="outline" onClick={() => ban(false)}>Απόκλεισε, τα ραντεβού μένουν</Button>
            </>
          ) : (
            <Button {...state("keep")} onClick={() => ban(false)}>Ναι, απόκλεισε</Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setComing(null); setError(null); }}>Άκυρο</Button>
        </span>
      ) : (
        <Button {...state("look")} variant="outline" aria-label={`Αποκλεισμός: ${name}`} onClick={look}>Αποκλεισμός</Button>
      )}
      {error && <span role="alert" style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</span>}
    </span>
  );
}
