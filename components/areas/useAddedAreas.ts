// =============================================================
// components/areas/useAddedAreas.ts
// =============================================================
// Villages the admin added to the areas (migration 121). They live in the
// table service_areas, not in lib/regions.ts, so they are read when a
// professional opens the picker. If that fails, the picker still has
// everything of our own list, and nothing already chosen is lost.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import type { AddedArea } from "@/lib/area-choice";
import { createClient } from "@/lib/supabase/client";

const NONE: AddedArea[] = [];

export function useAddedAreas(): AddedArea[] {
  const [added, setAdded] = useState(NONE);
  useEffect(() => {
    let open = true;
    createClient().from("service_areas").select("id, region, side, name, place, lat, lng").not("name", "is", null).order("name").limit(1000)
      .then(({ data, error }) => {
        if (error) console.warn("[useAddedAreas]", error.message);
        else if (open && data.length > 0) setAdded(data as AddedArea[]);
      });
    return () => { open = false; };
  }, []);
  return added;
}
