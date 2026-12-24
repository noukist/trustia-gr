// =============================================================
// components/admin/MissingServices.tsx
// =============================================================
// In the admin tab "Κατηγορίες": the services visitors did not find, the
// most wanted first (migration 115). One press starts a new category with
// that name; one that exists disappears from here by itself.
// =============================================================

"use client";

import { useRef, useState } from "react";
import { hideMissingService } from "@/app/actions/staff";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import Button from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { isAdminTab } from "@/lib/access/permissions";

export interface MissingServiceRow { key: string; name: string; times: number; last_at: string; hidden: boolean }

export default function MissingServices({ rows: initial, onCreate }: { rows: MissingServiceRow[]; onCreate: (name: string) => void }) {
  const [rows, setRows]   = useState(initial);
  const [all, setAll]     = useState(false);
  const [busy, setBusy]   = useState("");
  const [error, setError] = useState("");
  // The row that was just hidden takes its buttons with it
  const box = useRef<HTMLElement>(null);
  useKeepFocus(box, rows, !busy);
  const shown = rows.filter((r) => all || !r.hidden), hidden = rows.filter((r) => r.hidden).length;

  async function hide(row: MissingServiceRow) {
    setBusy(row.key); setError("");
    const result = await hideMissingService(row.key, !row.hidden).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
    setBusy("");
    if (!result.ok) return setError(result.message);
    setRows((list) => list.map((r) => (r.key === row.key ? { ...r, hidden: !r.hidden } : r)));
  }

  if (rows.length === 0) return null;
  return (
    <section ref={box} className="cats-box" aria-label="Τι λείπει, λένε οι επισκέπτες">
      <h3>Τι λείπει, λένε οι επισκέπτες</h3>
      <p className="cats-hint">Ο καθένας μπορεί να πατήσει πολλές φορές, οπότε οι αριθμοί είναι ένδειξη.
        {/* The page of PR 60: the link appears once that page exists */}
        {isAdminTab("stats") && <>{" "}<Link href="/admin?tab=stats">Δες και τις αναζητήσεις που δεν βρήκαν κανέναν</Link></>}
      </p>
      {shown.map((r) => (
        <div key={r.key} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem 1rem", borderTop: "1px solid var(--color-border)", marginTop: "0.75rem", paddingTop: "0.75rem", opacity: r.hidden ? 0.65 : 1 }}>
          <div style={{ flex: "1 1 180px", minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 600, overflowWrap: "anywhere" }}>{r.name}</p>
            <p className="cats-hint">{r.times === 1 ? "1 φορά" : `${r.times} φορές`}, τελευταία {new Date(r.last_at).toLocaleDateString("el-GR", { timeZone: "Europe/Athens" })}</p>
          </div>
          <Button size="sm" onClick={() => onCreate(r.name)}>Φτιάξε κατηγορία</Button>
          <Button size="sm" variant="ghost" loading={busy === r.key} onClick={() => void hide(r)}>{r.hidden ? "Δείξε ξανά" : "Κρύψε"}</Button>
        </div>
      ))}
      {error && <p role="alert" style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger)" }}>{error}</p>}
      {hidden > 0 && <div style={{ marginTop: "0.75rem" }}><Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Κρύψε όσα έβαλες στην άκρη" : `Δείξε και όσα έκρυψες (${hidden})`}</Button></div>}
    </section>
  );
}
