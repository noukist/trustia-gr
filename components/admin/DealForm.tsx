// =============================================================
// components/admin/DealForm.tsx
// =============================================================
// The two decisions about one member (admin tab "Συμφωνίες"):
//   LateDecision   they did not renew in time: keep their price or not
//   DealForm       give, change or stop a personal deal
// The database checks everything again (migration 125).
// =============================================================

"use client";

import { useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { decideLate, giveDeal, stopDeal } from "@/app/actions/deals";
import type { StaffResult } from "@/app/actions/staff";
import { greekDay, type MemberCard } from "@/lib/member-deals";

/** The reason: one press for the usual ones, or in one's own words */
function Reason({ id, value, usual, onChange }: { id: string; value: string; usual: string[]; onChange: (v: string) => void }) {
  return (
    <div>
      <Input id={id} label="Γιατί; Το βλέπει μόνο το προσωπικό" maxLength={300} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="deals-chips" style={{ marginTop: "0.5rem" }}>
        {usual.map((u) => <button key={u} type="button" aria-pressed={value === u} onClick={() => onChange(value === u ? "" : u)}>{u}</button>)}
      </div>
    </div>
  );
}

/** Runs an action, keeps the buttons busy and shows what went wrong */
function useDecision() {
  const [error, setError] = useState<string | null>(null);
  const [busy, start]     = useTransition();
  const [which, setWhich] = useState("");
  function run(name: string, action: () => Promise<StaffResult>) {
    setError(null); setWhich(name);
    start(async () => {
      const result = await action().catch((): StaffResult => ({ ok: false, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
      if (!result.ok) setError(result.message);
    });
  }
  return { run, setError, busy, loading: (name: string) => busy && which === name, error: error && <p role="alert" className="deals-error">{error}</p> };
}

const needReason = "Διάλεξε ή γράψε ένα γιατί.";

export function LateDecision({ id, decided, askedAt, canDecide, limit }: {
  id: string; decided: boolean; askedAt: string | null; canDecide: boolean; limit: number;
}) {
  const [reason, setReason] = useState("");
  const { run, setError, busy, loading, error } = useDecision();
  const press = (name: string, keep: boolean) => (reason.trim().length < 3 ? setError(needReason) : run(name, () => decideLate(id, keep, reason)));

  if (!canDecide) return <p className="deals-muted">Η καθυστέρηση είναι πάνω από {limit} μέρες. Το αποφασίζει κάποιος με δικαίωμα να δίνει συμφωνίες.</p>;
  return (
    <div>
      {askedAt && !decided && <p style={{ margin: "0 0 1rem" }}><b>Ζήτησε να κρατήσει την τιμή του προφίλ</b> στις {greekDay(askedAt)}.</p>}
      <Reason id="late-reason" value={reason} onChange={setReason} usual={["Το ξέχασε", "Μας έφερε κόσμο", "Είχε πρόβλημα με την πληρωμή"]} />
      <div className="deals-actions">
        <Button loading={loading("keep")} disabled={busy} onClick={() => press("keep", true)}>Κράτα την τιμή</Button>
        {!decided && <Button variant="ghost" loading={loading("no")} disabled={busy} onClick={() => press("no", false)}>Όχι αυτή τη φορά</Button>}
      </div>
      {error}
    </div>
  );
}

/** After "keep": for a wrong press */
export function UndoKeep({ id }: { id: string }) {
  const { run, busy, error } = useDecision();
  return <><Button size="sm" variant="outline" loading={busy} onClick={() => run("undo", () => decideLate(id, false, "Αναίρεση"))}>Αναίρεση</Button>{error}</>;
}

const YEARS: { label: string; months: number | null }[] = [{ label: "1 χρόνο", months: 12 }, { label: "3 χρόνια", months: 36 }, { label: "Χωρίς τέλος", months: null }];

/** The day a deal of so many months would end, as staff_give_deal works it out */
function endOf(from: string | null, months: number, now: number): string {
  const day = new Date(Math.max(now, from ? Date.parse(from) : 0));
  const wanted = day.getDate();
  day.setMonth(day.getMonth() + months);
  if (day.getDate() !== wanted) day.setDate(0); // 31 January + 1 month is the end of February
  return greekDay(day.toISOString());
}

export default function DealForm({ member, now }: { member: Pick<MemberCard, "id" | "deal" | "subscriptionUntil">; now: number }) {
  const [free,   setFree]   = useState(true);
  const [off,    setOff]    = useState("25");
  const [months, setMonths] = useState<number | null>(12);
  const [reason, setReason] = useState("");
  const [stopping, setStopping] = useState(false);
  const { run, setError, busy, loading, error } = useDecision();

  const percent = /^\d{1,2}$/.test(off.trim()) && Number(off) >= 1 ? Number(off) : null;
  const end     = months === null ? null : endOf(member.subscriptionUntil, months, now);
  const seen    = member.deal?.id ?? null;

  function give() {
    if (!free && percent === null) { setError("Γράψε έκπτωση από 1 έως 99."); return; }
    if (reason.trim().length < 3) { setError(needReason); return; }
    run("give", () => giveDeal(member.id, free ? null : percent, months, reason, seen));
  }

  return (
    <div>
      <div className="deals-chips" role="group" aria-label="Τι δίνεις">
        <button type="button" aria-pressed={free} onClick={() => setFree(true)}>Δωρεάν</button>
        <button type="button" aria-pressed={!free} onClick={() => setFree(false)}>Έκπτωση</button>
        {!free && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem" }}>
            <input aria-label="Έκπτωση στα εκατό" className="ui-field-input" inputMode="numeric" maxLength={2} value={off} onChange={(e) => setOff(e.target.value)} style={{ width: "4rem", textAlign: "center" }} />%
          </span>
        )}
      </div>
      <div className="deals-chips" role="group" aria-label="Για πόσο" style={{ margin: "0.75rem 0 1rem" }}>
        {YEARS.map((y) => <button key={y.label} type="button" aria-pressed={months === y.months} onClick={() => setMonths(y.months)}>{y.label}</button>)}
      </div>
      <Reason id="deal-reason" value={reason} onChange={setReason} usual={["Μας έφερε κόσμο", "Από τους πρώτους που μας στήριξαν", "Γνωριμία"]} />

      <p className="deals-preview">
        <small>Θα πάρει μήνυμα:</small>
        <b>Ευχαριστούμε. Αυτό είναι δικό σου.</b>{" "}
        {free ? "Η θέση σου στο Trustia είναι δωρεάν" : `Έχεις έκπτωση ${percent ?? "…"}% στη συνδρομή σου`}
        {end ? ` έως ${end}.` : free ? ", όσο υπάρχει το Trustia." : ", όσο υπάρχει το Trustia και ανανεώνεις."}
      </p>
      {end && member.subscriptionUntil && Date.parse(member.subscriptionUntil) > now && (
        <p className="deals-muted">Μετράει μετά τις {greekDay(member.subscriptionUntil)}, που καλύπτεται ήδη.</p>
      )}

      <div className="deals-actions">
        <Button loading={loading("give")} disabled={busy} onClick={give}>{member.deal ? "Άλλαξε τη συμφωνία" : "Δώσε τη συμφωνία"}</Button>
        {member.deal && !stopping && <Button variant="ghost" disabled={busy} onClick={() => setStopping(true)}>Σταμάτησέ τη</Button>}
      </div>
      {member.deal && stopping && (
        <div className="deals-actions" role="group" aria-label="Τέλος συμφωνίας" style={{ alignItems: "center" }}>
          <span style={{ fontSize: "0.875rem" }}>
            {member.deal.percent === null ? "Θα έχει 30 μέρες να διαλέξει πλάνο." : "Η έκπτωση σταματά από την επόμενη πληρωμή."} Γράψε πάνω το γιατί.
          </span>
          <Button size="sm" loading={loading("stop")} disabled={busy} onClick={() => (reason.trim().length < 3 ? setError(needReason) : run("stop", () => stopDeal(member.id, reason, member.deal!.id)))}>Ναι, σταμάτησέ τη</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setStopping(false)}>Άκυρο</Button>
        </div>
      )}
      {error}
    </div>
  );
}
