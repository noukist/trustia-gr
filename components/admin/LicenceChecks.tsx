// =============================================================
// components/admin/LicenceChecks.tsx
// =============================================================
// Admin, tab "Επαγγελματίες": the licences that wait for a check. Shows
// nothing when none waits.
//
// "Ελέγχθηκε" is a promise to customers, so the box says what to do
// first. The answer goes through check_licence() (migration 035), which
// refuses it when the professional changed the licence meanwhile.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { licenceRule } from "@/lib/licences";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

interface Row {
  professional_id: string;
  category_id:     string;
  licence_number:  string;
  issuer:          string;
  name:            string;
  phone:           string | null;
}

/** Shown at once; the next ones come up as these are answered */
const MAX_ROWS = 20;

/** One person may have several, one for each trade */
const keyOf = (row: Row) => `${row.professional_id} ${row.category_id}`;

const readWaiting = () => createClient()
  .rpc("licences_to_check", {}, { count: "exact" })
  .limit(MAX_ROWS);

export default function LicenceChecks() {
  const [rows,  setRows]  = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy,  setBusy]  = useState<string | null>(null);
  const [error, setError] = useState("");

  function show({ data, count, error: readError }: Awaited<ReturnType<typeof readWaiting>>) {
    if (readError) {
      console.error("[LicenceChecks]", readError.message);
      setError("Οι άδειες δεν φορτώθηκαν. Ανανέωσε τη σελίδα.");
      return;
    }
    setRows((data ?? []) as Row[]);
    setTotal(count ?? 0);
  }

  useEffect(() => { void readWaiting().then(show); }, []);

  async function answer(row: Row, ok: boolean) {
    setBusy(keyOf(row));
    setError("");
    const { error: rpcError } = await createClient().rpc("check_licence", {
      p_professional_id: row.professional_id,
      p_number:          row.licence_number,
      p_name:            row.name,
      p_ok:              ok,
      p_note:            notes[keyOf(row)] ?? null,
      p_category_id:     row.category_id,
    });
    if (rpcError) {
      console.error("[LicenceChecks]", rpcError.message);
      setError(rpcError.code === "P0002"
        ? "Ο επαγγελματίας άλλαξε τα στοιχεία στο μεταξύ. Δες τα ξανά."
        : rpcError.message === "own_profile" ? "Είναι η δική σου άδεια. Πρέπει να την ελέγξει κάποιος άλλος."
        : rpcError.message === "not_allowed" ? "Δεν έχεις δικαίωμα για αυτό."
        : "Δεν αποθηκεύτηκε. Δοκίμασε ξανά.");
    }
    show(await readWaiting());
    setBusy(null);
  }

  if (rows.length === 0 && !error) return null;

  return (
    <section
      aria-labelledby="licence-checks"
      style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "16px", padding: "1.25rem", marginBottom: "1.5rem" }}
    >
      <h3 id="licence-checks" style={{ margin: "0 0 0.25rem", fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
        Άδειες για έλεγχο ({total})
      </h3>
      <p style={{ margin: "0 0 0.5rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        Πάτα «Ελέγχθηκε» μόνο αν είδες την άδεια ή το επιβεβαίωσε η υπηρεσία που την έδωσε. Το προφίλ θα το γράφει στους πελάτες.
      </p>
      {error && <p role="alert" style={{ margin: "0.5rem 0", fontSize: "0.875rem", color: "var(--color-danger-text)" }}>{error}</p>}

      {rows.map((row) => {
        const name = row.name;
        const wait = busy === keyOf(row);
        return (
          <div key={keyOf(row)} style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem 1.25rem", alignItems: "flex-end", padding: "1rem 0 0", marginTop: "1rem", borderTop: "1px solid var(--color-border)" }}>
            <div style={{ flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere", fontSize: "0.875rem", lineHeight: 1.55 }}>
              <strong style={{ color: "var(--color-text)" }}>{name}</strong>{row.phone && ` · ${row.phone}`}
              <br />{licenceRule(row.category_id)?.el ?? row.category_id}
              <br />Αρ. <strong>{row.licence_number}</strong> · {row.issuer}
            </div>
            <div style={{ flex: "1 1 200px" }}>
              <Input id={`note-${row.professional_id}-${row.category_id}`} label="Αν όχι, γιατί" maxLength={300} value={notes[keyOf(row)] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [keyOf(row)]: e.target.value }))} />
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <Button variant="primary" disabled={wait} aria-label={`Η άδεια ελέγχθηκε: ${name}`} onClick={() => answer(row, true)}>{wait ? "Αποθήκευση…" : "Ελέγχθηκε"}</Button>
              <Button variant="outline" disabled={wait} aria-label={`Η άδεια δεν επιβεβαιώθηκε: ${name}`} onClick={() => answer(row, false)}>Δεν επιβεβαιώθηκε</Button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
