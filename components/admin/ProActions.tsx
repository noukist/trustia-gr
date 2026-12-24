// =============================================================
// components/admin/ProActions.tsx
// =============================================================
// The buttons of one row in the admin's list of professionals. Shows
// only what the person may do; the database checks again.
// =============================================================

"use client";

import Button from "@/components/ui/Button";
import ConfirmButton from "@/components/admin/ConfirmButton";
import { setProfessionalStatus, verifyPayment } from "@/app/actions/staff";

export default function ProActions({ id, name, status, waitingPayment, canSetStatus, canVerify, canDeal }: {
  id:             string;
  name:           string;
  status:         string;
  /** Subscription that waits for a payment */
  waitingPayment: string | null;
  canSetStatus:   boolean;
  canVerify:      boolean;
  canDeal:        boolean;
}) {
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
      {canVerify && waitingPayment && (
        <ConfirmButton key="pay" variant="primary" label={`Επιβεβαίωση πληρωμής: ${name}`} question="Πληρώθηκε η συνδρομή;" yes="Ναι, πληρώθηκε" action={() => verifyPayment(waitingPayment)}>
          Πληρώθηκε
        </ConfirmButton>
      )}
      {canDeal && <Button size="sm" variant="outline" href={`/admin?tab=deals&pro=${id}`} aria-label={`Συμφωνία: ${name}`}>Συμφωνία</Button>}
      {canSetStatus && status === "active" && (
        <ConfirmButton key="ban" label={`Αποκλεισμός: ${name}`} question="Να κρυφτεί από το site;" yes="Ναι, απόκλεισε" action={() => setProfessionalStatus(id, "banned")}>
          Αποκλεισμός
        </ConfirmButton>
      )}
      {canSetStatus && status !== "active" && (
        <ConfirmButton key="on" label={`Ενεργοποίηση: ${name}`} action={() => setProfessionalStatus(id, "active")}>
          {status === "banned" ? "Άρση αποκλεισμού" : "Ενεργοποίηση"}
        </ConfirmButton>
      )}
    </span>
  );
}
