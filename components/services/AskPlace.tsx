// =============================================================
// components/services/AskPlace.tsx
// =============================================================
// "Πού;" at the top of the results when no place is chosen, because
// a plumber at the other end of Greece helps nobody.
//
// Three ways to answer, none of them needs a paid service:
//   1. type any place of Greece, or pick one that is suggested
//   2. "Κοντά μου", part of the place field: the browser asks for
//      permission first, and the page gets only the name of a place
//   3. ignore it: the list of all Greece is right below
// =============================================================

"use client";

import { useRef, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { isSamePlace } from "@/lib/places";
import type { FoundPlace } from "@/lib/area-choice";
import Button from "@/components/ui/Button";
import LocationAutocomplete, { wholeName, type LocationResult } from "@/components/ui/LocationAutocomplete";

export default function AskPlace() {
  const say      = useSay();
  const router   = useRouter();
  const pathname = usePathname();
  const search   = useSearchParams();

  const [typed, setTyped]     = useState("");
  const [asking, setAsking]   = useState(false);
  const [error, setError]     = useState("");
  const [loading, start]      = useTransition();
  // Leaving the field can pick the typed place by itself, a moment before
  // the press on the button arrives: then the search is already on its way
  const gone = useRef(false);

  /** Same address as before, plus the place. The other filters stay. */
  function go({ displayName, lat, lng, placeId }: Partial<LocationResult> & { displayName: string }) {
    gone.current = true;
    const params = new URLSearchParams(search.toString());
    params.set("location", displayName);
    if (placeId) params.set("placeId", placeId);
    // 0,0 is what the autocomplete sends when Google gave no point
    if (lat !== undefined && lng !== undefined && (lat !== 0 || lng !== 0)) {
      params.set("lat", String(lat));
      params.set("lng", String(lng));
    }
    params.delete("page");
    start(() => router.push(`${pathname}?${params.toString()}`));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (gone.current) return;
    const text = typed.trim();
    if (!text) return setError(say("Γράψε πόλη ή περιοχή.", "Type a city or an area."));
    setAsking(true);
    // Typed faster than the suggestions came. When one place has that name it
    // goes on with its Greek name and its position, otherwise the page decides
    const answer = await fetch(`/api/villages?q=${encodeURIComponent(text)}`).then((r) => r.json()).catch(() => null) as { places: FoundPlace[] } | null;
    setAsking(false);
    const same = (answer?.places ?? []).filter((p) => isSamePlace(p.name, text));
    if (gone.current) return;
    go(same.length === 1 ? { displayName: wholeName(same[0]), lat: same[0].lat, lng: same[0].lng, placeId: same[0].id } : { displayName: text });
  }

  return (
    <section aria-labelledby="ask-place" style={{ maxWidth: "1200px", margin: "0 auto", padding: "1.25rem 1.5rem 0" }}>
      <form
        onSubmit={submit}
        style={{
          backgroundColor: "var(--color-primary-bg)",
          border:          "1.5px solid var(--color-primary)",
          borderRadius:    "14px",
          padding:         "1rem 1.125rem",
        }}
      >
        <h2 id="ask-place" style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.625rem" }}>
          {say("Πού;", "Where?")}
        </h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", alignItems: "flex-start" }}>
          <LocationAutocomplete
            nearMe
            placeholder={say("Πόλη, χωριό ή περιοχή", "City, village or area")}
            onTextChange={(text) => { gone.current = false; setTyped(text); setError(""); }}
            onSelect={go}
          />
          <Button type="submit" icon={Search} loading={loading || asking}>{say("Βρες κοντά", "Search here")}</Button>
        </div>
        {error && (
          <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text, var(--color-danger))" }}>
            {error}
          </p>
        )}
        <p style={{ margin: "0.625rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
          {say("Ή δες παρακάτω όλη την Ελλάδα.", "Or see all of Greece below.")}
        </p>
      </form>
    </section>
  );
}
