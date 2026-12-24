// =============================================================
// components/services/MissingPlace.tsx
// =============================================================
// Says that a village is not among the areas professionals choose from,
// and counts that somebody searched there (migration 121). Only the number
// of the village goes to the database: not who, and not where they are.
//
// In the browser and not on the server, so that robots do not count.
// =============================================================

"use client";

import { useEffect } from "react";
import { MapPin } from "lucide-react";
import { useSay } from "@/lib/say";
import { createClient } from "@/lib/supabase/client";

// Filters, sorting and pages open the same search again: counted once,
// until the page is loaded anew. In memory only.
const counted = new Set<string>();

export default function MissingPlace({ id, name }: { id: string; name: string }) {
  const say = useSay();
  useEffect(() => {
    if (counted.has(id)) return;
    counted.add(id);
    createClient().rpc("count_missing_place", { p_settlement_id: Number(id.slice(3)) })
      .then(({ error }) => { if (error) console.warn("[MissingPlace]", error.message); });
  }, [id]);

  return (
    <p style={{ display: "flex", gap: "0.625rem", margin: "0 0 1.25rem", padding: "0.75rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)", fontSize: "0.9375rem", lineHeight: 1.5, color: "var(--color-text)" }}>
      <MapPin size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.15rem", color: "var(--color-primary-text)" }} />
      <span>
        <strong>{name}:</strong>{" "}
        {say("δεν είναι ακόμα στις περιοχές που διαλέγουν οι επαγγελματίες. Το σημειώσαμε.",
          "not yet among the areas professionals choose from. We made a note.")}
      </span>
    </p>
  );
}
