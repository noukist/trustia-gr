// =============================================================
// components/services/SearchCounter.tsx
// =============================================================
// Counts a search for the statistics of the admin: which service, which
// city, how many were found. Nothing about who searched: no id, no
// cookie, nothing kept in the browser (migration 100).
//
// In the browser and not on the server, so that robots do not count.
// Renders nothing.
// =============================================================

"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  category:  string;
  place:     string;
  lat:       number | null;
  lng:       number | null;
  found:     number;
  /** Without the made-up profiles */
  foundReal: number;
}

// Filters, sorting and pages open the same search again: counted once,
// until the page is loaded anew. In memory only.
const counted = new Set<string>();

export default function SearchCounter({ category, place, lat, lng, found, foundReal }: Props) {
  useEffect(() => {
    const search = `${category}|${place}`;
    if (search === "|" || counted.has(search)) return;
    counted.add(search);
    createClient()
      .rpc("count_search", { p_category: category, p_place: place, p_lat: lat, p_lng: lng, p_found: found, p_found_real: foundReal })
      .then(({ error }) => { if (error) console.warn("[SearchCounter]", error.message); });
  }, [category, place, lat, lng, found, foundReal]);
  return null;
}
