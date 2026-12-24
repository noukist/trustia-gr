// =============================================================
// components/booking/FreeDays.tsx
// =============================================================
// "Οι πρώτες ελεύθερες μέρες": the first days with room, one press each.
// The date field of the browser cannot show which days somebody works, so
// a customer pressed one closed day after the other and gave up.
//
// Used by the booking form and by "another time" (OtherTimeForm).
// The field stays beside it, for any other day.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import { useFormat } from "@/lib/format";
import { useSay } from "@/lib/say";
import { nextFreeDays } from "@/lib/slots";
import { createClient } from "@/lib/supabase/client";

export default function FreeDays({ professionalId, minutes, value, onPick }: {
  professionalId: string;
  /** How long the job takes: a day counts only if that fits */
  minutes: number;
  value:   string;
  onPick:  (day: string) => void;
}) {
  const say = useSay();
  const fmt = useFormat();
  const [found, setFound] = useState<{ works: boolean; days: string[] } | null>(null);

  useEffect(() => {
    let open = true;
    nextFreeDays(createClient(), professionalId, minutes)
      .then((f) => { if (open) setFound(f); })
      .catch((e) => console.error("[FreeDays]", e)); // a help only: the date field works without it
    return () => { open = false; };
  }, [professionalId, minutes]);

  if (!found) return null;
  const note: React.CSSProperties = { margin: "0 0 1rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)" };
  if (!found.works) return <p style={note}>{say("Δεν έχει βάλει ώρες ακόμα. Πάρε τηλέφωνο.", "No working hours have been set yet. Please call.")}</p>;
  if (found.days.length === 0) return <p style={note}>{say("Δεν βρήκαμε ελεύθερη ώρα στις επόμενες εβδομάδες. Πάρε τηλέφωνο ή δες μια πιο μακρινή μέρα.", "We found no free time in the coming weeks. Call, or try a later day.")}</p>;
  return (
    <div role="group" aria-label={say("Οι πρώτες ελεύθερες μέρες", "The first free days")} style={{ marginBottom: "1rem" }}>
      <p style={{ ...note, margin: "0 0 0.5rem", fontWeight: 600 }}>{say("Οι πρώτες ελεύθερες μέρες", "The first free days")}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        {found.days.map((day) => (
          <Button key={day} size="sm" variant={day === value ? "primary" : "outline"} aria-pressed={day === value} onClick={() => onPick(day)}>{fmt.weekday(day)}</Button>
        ))}
      </div>
    </div>
  );
}
