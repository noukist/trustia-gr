// =============================================================
// components/services/AskPlace.tsx
// =============================================================
// "Πού;" at the top of the results when no place is chosen, because
// a plumber at the other end of Greece helps nobody.
//
// Three ways to answer, none of them needs a paid service:
//   1. type a place we know (lib/places.ts) or pick one from Google
//   2. "Κοντά μου": the browser asks for permission first. The point is
//      rounded to about 1 km before it goes anywhere
//   3. ignore it: the list of all Greece is right below
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { LocateFixed, Search } from "lucide-react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { findPlace, nearestName } from "@/lib/known-places";
import Button from "@/components/ui/Button";
import LocationAutocomplete from "@/components/ui/LocationAutocomplete";

interface Chosen { name: string; lat?: number; lng?: number; placeId?: string }

export default function AskPlace() {
  const say      = useSay();
  const router   = useRouter();
  const pathname = usePathname();
  const search   = useSearchParams();

  const [typed, setTyped]       = useState("");
  const [locating, setLocating] = useState(false);
  const [error, setError]       = useState("");
  const [loading, start]        = useTransition();

  /** Same address as before, plus the place. The other filters stay. */
  function go({ name, lat, lng, placeId }: Chosen) {
    const params = new URLSearchParams(search.toString());
    params.set("location", name);
    if (placeId) params.set("placeId", placeId);
    // 0,0 is what the autocomplete sends when Google gave no point
    if (lat !== undefined && lng !== undefined && (lat !== 0 || lng !== 0)) {
      params.set("lat", String(lat));
      params.set("lng", String(lng));
    }
    params.delete("page");
    start(() => router.push(`${pathname}?${params.toString()}`));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!typed.trim()) return setError(say("Γράψε πόλη ή περιοχή.", "Type a city or an area."));
    // The search compares Greek names, so a place we know always goes with its Greek one
    const place = findPlace(typed);
    go(place ? { name: place.el, lat: place.lat, lng: place.lng } : { name: typed.trim() });
  }

  function nearMe() {
    setError("");
    const failed = () => {
      setLocating(false);
      setError(say("Δεν βρήκαμε πού είσαι. Γράψε την πόλη ή την περιοχή.", "We could not find where you are. Type the city or area."));
    };
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocating(false);
      const [lat, lng] = [coords.latitude, coords.longitude].map((n) => Math.round(n * 100) / 100);
      const near = nearestName(lat, lng);
      go({ lat, lng, name: near
        ? say(`κοντά σε ${near.el}`, `near ${near.en}`)
        : say("κοντά μου", "near me") });
    }, failed, { timeout: 10_000, maximumAge: 600_000 });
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
            placeholder={say("Πόλη ή περιοχή", "City or area")}
            onTextChange={(text) => { setTyped(text); setError(""); }}
            onSelect={(p) => go({ name: p.displayName, lat: p.lat, lng: p.lng, placeId: p.placeId })}
          />
          <Button type="submit" icon={Search} loading={loading}>{say("Βρες κοντά", "Search here")}</Button>
          <Button type="button" variant="outline" icon={LocateFixed} loading={locating} onClick={nearMe}>
            {say("Κοντά μου", "Near me")}
          </Button>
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
