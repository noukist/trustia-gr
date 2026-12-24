// =============================================================
// components/admin/StopForm.tsx
// =============================================================
// Why a profile is stopped: a reason from the list, and a few words to
// the professional. Used by the ban and by the cases that wait.
// =============================================================

"use client";

import { STOP_REASONS, type StopReason } from "@/lib/stop-reasons";

const field: React.CSSProperties = {
  display: "block", width: "100%", boxSizing: "border-box", marginTop: "0.25rem", padding: "0.5rem 0.625rem", border: "1.5px solid var(--color-border)", borderRadius: "8px",
  backgroundColor: "var(--color-bg)", color: "var(--color-text)", font: "inherit", fontWeight: 400, fontSize: "1rem", lineHeight: 1.5,
};

export interface Why { reason: StopReason | ""; note: string }

/** What is missing before it can be sent, or null */
export const missingWhy = ({ reason, note }: Why): string | null =>
  !reason ? "Διάλεξε πρώτα την αιτία." : reason === "terms" && !note.trim() ? "Γράψε ποιος όρος δεν τηρήθηκε." : null;

export default function StopForm({ why, onChange, disabled }: { why: Why; onChange: (why: Why) => void; disabled: boolean }) {
  return (
    <>
      <label style={{ width: "100%", fontWeight: 600 }}>
        Αιτία
        <select value={why.reason} disabled={disabled} onChange={(e) => onChange({ ...why, reason: e.target.value as StopReason | "" })} style={field}>
          <option value="">Διάλεξε…</option>
          {Object.entries(STOP_REASONS).map(([id, { staff }]) => <option key={id} value={id}>{staff}</option>)}
        </select>
      </label>
      <label style={{ width: "100%", fontWeight: 600 }}>
        Δυο λόγια προς τον επαγγελματία{why.reason === "terms" ? "" : ", αν χρειάζονται"}
        <textarea value={why.note} disabled={disabled} rows={3} maxLength={500} onChange={(e) => onChange({ ...why, note: e.target.value })} style={{ ...field, resize: "vertical" }} />
      </label>
      <span style={{ color: "var(--color-text-muted)" }}>Τα διαβάζει ο επαγγελματίας. Μη γράψεις ποιος τον ανέφερε. Μια κακή κριτική ή μια διαφωνία δεν είναι αιτία.</span>
      {why.reason === "complaints" && <span style={{ fontWeight: 600 }}>Διάλεξέ το μόνο αν υπήρξαν πράγματι πολλά παράπονα: αν ακυρωθούν ραντεβού, οι πελάτες διαβάζουν ότι ο λογαριασμός έκλεισε ύστερα από παράπονα χρηστών.</span>}
    </>
  );
}
