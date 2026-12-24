// =============================================================
// components/admin/DemandList.tsx
// =============================================================
// Admin tab "Κατηγορίες": what people searched for and did not find,
// from the "notify me" form of the search (notification_requests).
// Counts only: the addresses are for the one email, not for reading.
// =============================================================

import CategoryLabel from "@/components/ui/CategoryLabel";

export interface DemandRow {
  category_id: string;
  location:    string;
  email:       string;
  notified_at: string | null;
}

interface Line { categoryId: string; place: string; waiting: number; told: number }

/** Most wanted first. Made-up requests of the demo data are left out and only counted */
export function groupDemand(rows: DemandRow[]): { lines: Line[]; madeUp: number } {
  const real  = rows.filter((r) => !r.email.toLowerCase().endsWith(".invalid"));
  const lines = new Map<string, Line>();
  for (const r of real) {
    const place = r.location.split(",")[0].trim();
    const key   = `${r.category_id}|${place.toLocaleLowerCase("el")}`;
    const line  = lines.get(key) ?? { categoryId: r.category_id, place, waiting: 0, told: 0 };
    if (r.notified_at) line.told++; else line.waiting++;
    lines.set(key, line);
  }
  return {
    lines:  [...lines.values()].sort((a, b) => b.waiting - a.waiting || b.told - a.told),
    madeUp: rows.length - real.length,
  };
}

export default function DemandList({ lines, madeUp, names }: ReturnType<typeof groupDemand> & {
  /** Category id → Greek name */
  names: Record<string, string>;
}) {
  return (
    <section style={{ padding: "1.25rem", marginBottom: "1.5rem", borderRadius: "12px", border: "1px solid var(--color-border)", backgroundColor: "var(--color-bg-elevated)" }}>
      <h3 style={{ margin: "0 0 0.25rem", fontSize: "1rem", fontWeight: 700 }}>Τι έψαξαν και δεν βρήκαν</h3>
      <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        Από τη φόρμα «Ειδοποίηση» της αναζήτησης. Μόλις γραφτεί επαγγελματίας που ταιριάζει, φεύγει μόνο του ένα email.
      </p>
      {lines.length > 0 ? (
        <ul style={{ listStyle: "none", margin: "0.75rem 0 0", padding: 0 }}>
          {lines.slice(0, 30).map((l) => (
            <li key={`${l.categoryId}|${l.place}`} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.25rem 1rem", padding: "0.625rem 0", borderTop: "1px solid var(--color-border)", fontSize: "0.9375rem" }}>
              <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "0 0.5rem", minWidth: 0, overflowWrap: "anywhere" }}>
                <CategoryLabel id={l.categoryId}>{names[l.categoryId] ?? l.categoryId}</CategoryLabel>
                <span style={{ color: "var(--color-text-muted)" }}>{l.place || "οπουδήποτε"}</span>
              </span>
              <span style={{ color: "var(--color-text-muted)" }}>
                {[l.waiting && `${l.waiting} ${l.waiting === 1 ? "περιμένει" : "περιμένουν"}`, l.told && `${l.told} ειδοποιήθηκαν`].filter(Boolean).join(", ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: "0.75rem 0 0", fontSize: "0.9375rem" }}>Δεν περιμένει κανείς αυτή τη στιγμή.</p>
      )}
      {(madeUp > 0 || lines.length > 30) && (
        <p style={{ margin: "0.75rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
          {[lines.length > 30 && `Φαίνονται οι 30 πρώτες από ${lines.length} γραμμές.`,
            madeUp > 0 && `Φανταστικά αιτήματα του demo, που δεν μετριούνται και δεν παίρνουν email: ${madeUp}.`].filter(Boolean).join(" ")}
        </p>
      )}
    </section>
  );
}
