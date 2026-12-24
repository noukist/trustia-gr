// =============================================================
// components/dashboard/LicenceEditor.tsx
// =============================================================
// Dashboard, tab "Profile": the professional writes the number of their
// licence and sees whether it was checked. Shown only in the trades of
// lib/licences.ts; for the others it renders nothing.
//
// TABLE: professional_licences (migration 035), written only through the
//   function declare_licence(). A change starts a new check.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { LICENCE_ISSUER_MAX, LICENCE_NUMBER_MAX, licenceRule } from "@/lib/licences";
import { useSay } from "@/lib/say";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

interface Row {
  category_id:    string;
  licence_number: string;
  issuer:         string;
  status:         "declared" | "verified" | "refused";
  note:           string | null;
  checked_name:   string | null;
}

const readLicence = (professionalId: string, categoryId: string) => createClient()
  .from("professional_licences")
  .select("category_id, licence_number, issuer, status, note, checked_name")
  .eq("professional_id", professionalId)
  .eq("category_id", categoryId) // one for each trade (161)
  .maybeSingle<Row>();

export default function LicenceEditor({ professionalId, categoryId, main = true, name }: {
  professionalId: string;
  categoryId:     string;
  /** The main trade; the others get ids of their own on the page */
  main?:          boolean;
  /** First and last name as saved: a check counts only for the name it was made for */
  name:           string;
}) {
  const say  = useSay();
  const rule = licenceRule(categoryId);
  const [row,     setRow]     = useState<Row | null>(null);
  const [number,  setNumber]  = useState("");
  const [issuer,  setIssuer]  = useState("");
  const [state,   setState]   = useState<"loading" | "ready" | "saving" | "saved" | "failed" | "unread">("loading");

  /** Puts what was read in the form; false when it could not be read */
  function show({ data, error }: Awaited<ReturnType<typeof readLicence>>): boolean {
    if (error) {
      console.error("[LicenceEditor]", error.message);
      return false;
    }
    if (data) {
      setRow(data);
      setNumber(data.licence_number);
      setIssuer(data.issuer);
    }
    return true;
  }

  useEffect(() => {
    if (rule) void readLicence(professionalId, categoryId).then((answer) => setState(show(answer) ? "ready" : "unread"));
  }, [professionalId, categoryId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rule) return null;
  const suffix = main ? "" : `-${categoryId}`;

  async function save() {
    setState("saving");
    const { error } = await createClient().rpc("declare_licence", { p_number: number.trim(), p_issuer: issuer.trim(), p_category_id: categoryId });
    if (error) console.error("[LicenceEditor]", error.message);
    else show(await readLicence(professionalId, categoryId));
    setState(error ? "failed" : "saved");
  }

  const verified = row?.status === "verified" && row.checked_name === name;
  const status = !row
    ? say("Δεν έχεις δηλώσει άδεια. Το προφίλ σου το γράφει στους πελάτες.", "You have not declared a licence. Your profile tells customers so.")
    : verified
      ? say("Ελέγχθηκε. Το προφίλ σου το γράφει στους πελάτες. Αν αλλάξεις κάτι εδώ ή το όνομά σου, θα χρειαστεί νέος έλεγχος.", "Checked. Your profile tells customers so. If you change anything here, or your name, it needs a new check.")
      : row.status === "refused"
        ? say("Δεν μπορέσαμε να την επιβεβαιώσουμε. Διόρθωσέ την και αποθήκευσε ξανά.", "We could not confirm it. Correct it and save again.") + (row.note ? ` (${row.note})` : "")
        : say("Δηλώθηκε και περιμένει έλεγχο.", "Declared and waiting to be checked.");

  return (
    <section
      id={`licence${suffix}`}
      style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.5rem", marginTop: "1.25rem" }}
    >
      <h3 style={{ margin: "0 0 0.25rem", fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
        {say(rule.el, rule.en)}
      </h3>

      {state === "loading" ? (
        <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{say("Φόρτωση…", "Loading…")}</p>
      ) : state === "unread" ? (
        <p role="alert" style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-danger-text)" }}>
          {say("Η άδεια δεν φορτώθηκε. Ανανέωσε τη σελίδα.", "The licence was not loaded. Refresh the page.")}
        </p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>{status}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: "0.75rem", marginBottom: "0.75rem" }}>
            <Input id={`licence-number${suffix}`} label={say("Αριθμός", "Number")} value={number} maxLength={LICENCE_NUMBER_MAX} required
              onChange={(e) => { setNumber(e.target.value); setState("ready"); }} />
            <Input id={`licence-issuer${suffix}`} label={say("Ποιος την έδωσε", "Issued by")} placeholder={say(rule.issuerEl, rule.issuerEn)} value={issuer} maxLength={LICENCE_ISSUER_MAX} required
              onChange={(e) => { setIssuer(e.target.value); setState("ready"); }} />
          </div>
          <p style={{ margin: "0 0 1rem", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {say("Τον αριθμό τον βλέπεις μόνο εσύ και η διαχείριση του Trustia.", "Only you and the Trustia admins can see the number.")}
          </p>
          <Button type="submit" variant="primary" disabled={state === "saving" || !number.trim() || !issuer.trim()}>
            {state === "saving" ? say("Αποθήκευση…", "Saving…") : say("Αποθήκευση άδειας", "Save licence")}
          </Button>
          <span role="status" style={{ marginLeft: "0.75rem", fontSize: "0.875rem", color: state === "failed" ? "var(--color-danger-text)" : "var(--color-primary-text)" }}>
            {state === "saved"  && say("Αποθηκεύτηκε", "Saved")}
            {state === "failed" && say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
          </span>
        </form>
      )}
    </section>
  );
}
