// =============================================================
// components/admin/MissingPlaces.tsx
// =============================================================
// In the admin tab "Κατηγορίες": villages customers searched for that
// professionals cannot choose yet, the most wanted first (migration 121).
// One press adds a village to the areas. It can be taken away again while
// nobody has chosen it.
// The names are looked up on the server (admin/page.tsx): the database has
// only the number of each village.
// =============================================================

"use client";

import { useState } from "react";
import { addArea, hideMissingPlace, removeArea } from "@/app/actions/staff";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Button from "@/components/ui/Button";

export interface MissingPlaceRow { id: number; name: string; where: string; times: number; last_at: string; hidden: boolean }
export interface AddedPlaceRow { id: number; name: string; where: string }

const line = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem 1rem", borderTop: "1px solid var(--color-border)", marginTop: "0.75rem", paddingTop: "0.75rem" } as const;
const hint = { margin: 0, fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" } as const;

export default function MissingPlaces({ wanted, added }: { wanted: MissingPlaceRow[]; added: AddedPlaceRow[] }) {
  const [all, setAll] = useState(false);
  const shown = wanted.filter((r) => all || !r.hidden), hidden = wanted.filter((r) => r.hidden).length;
  if (wanted.length === 0 && added.length === 0) return null;

  const title = (r: { name: string; where: string }) => (
    <div style={{ flex: "1 1 180px", minWidth: 0 }}>
      <p style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 600 }}>{r.name}{r.where && <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>, {r.where}</span>}</p>
      {"times" in r && <p style={hint}>{r.times === 1 ? "1 αναζήτηση" : `${r.times} αναζητήσεις`}, τελευταία {new Date((r as MissingPlaceRow).last_at).toLocaleDateString("el-GR", { timeZone: "Europe/Athens" })}</p>}
    </div>
  );

  return (
    <section id="missing-places" aria-labelledby="missing-places-title" style={{ background: "var(--color-bg-elevated)", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "1.25rem", marginBottom: "1.5rem", scrollMarginTop: "80px" }}>
      <h3 id="missing-places-title" style={{ margin: "0 0 0.25rem", fontSize: "1rem", fontWeight: 700 }}>Χωριά που ζητούν οι πελάτες</h3>
      <p style={hint}>Δεν είναι ακόμα στις περιοχές που διαλέγουν οι επαγγελματίες. Κρατάμε μόνο το χωριό και πόσες φορές το έψαξαν, οπότε οι αριθμοί είναι ένδειξη.</p>

      {shown.map((r) => (
        <div key={r.id} style={{ ...line, opacity: r.hidden ? 0.65 : 1 }}>
          {title(r)}
          <ConfirmButton variant="primary" action={() => addArea(r.id)} label={`Πρόσθεσε: ${r.name}`}>Πρόσθεσε στις περιοχές</ConfirmButton>
          <ConfirmButton variant="ghost" action={() => hideMissingPlace(r.id, !r.hidden)} label={`${r.hidden ? "Δείξε ξανά" : "Κρύψε"}: ${r.name}`}>{r.hidden ? "Δείξε ξανά" : "Κρύψε"}</ConfirmButton>
        </div>
      ))}
      {shown.length === 0 && <p style={{ ...hint, marginTop: "0.75rem" }}>Κανένα αυτή τη στιγμή.</p>}
      {hidden > 0 && <div style={{ marginTop: "0.75rem" }}><Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Κρύψε όσα έβαλες στην άκρη" : `Δείξε και όσα έκρυψες (${hidden})`}</Button></div>}

      {added.length > 0 && (
        <details style={{ marginTop: "1rem" }}>
          <summary style={{ cursor: "pointer", fontSize: "0.9375rem", fontWeight: 600 }}>Όσα πρόσθεσες ({added.length})</summary>
          {added.map((r) => (
            <div key={r.id} style={line}>
              {title(r)}
              <ConfirmButton action={() => removeArea(r.id)} label={`Βγάλε: ${r.name}`}>Βγάλε</ConfirmButton>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
