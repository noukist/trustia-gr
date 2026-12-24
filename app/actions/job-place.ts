// =============================================================
// app/actions/job-place.ts
// =============================================================
// Server Action: is the place of a job farther than the professional goes?
// Asked by the booking forms once the customer has chosen the place, so
// that nobody in Θεσσαλονίκη sends a request to Athens without a word.
//
// The rule is the one of the search (lib/nearby.ts): chosen areas decide,
// and without any the distance from the base does. It only tells; the
// request can still be sent. A Server Action because the list of villages
// stays on the server.
// =============================================================

"use server";

import { isTooFar } from "@/lib/nearby";
import { createClient } from "@/lib/supabase/server";

export interface FarPlace { /** From the base or the nearest chosen area, rounded */ km: number; from: string }

export async function farPlace(professionalId: string, placeId: string): Promise<FarPlace | null> {
  // Server Actions are public endpoints: never trust the arguments' types
  if (typeof professionalId !== "string" || typeof placeId !== "string" || placeId.length > 60) return null;
  const supabase = await createClient();
  const [person, areas] = await Promise.all([
    supabase.from("professionals").select("city, lat, lng").eq("id", professionalId).maybeSingle(),
    supabase.from("professional_areas").select("area_id").eq("professional_id", professionalId),
  ]);
  if (person.error || areas.error || !person.data) return null; // a wrong warning is worse than none
  return isTooFar(placeId, person.data, areas.data.map((a) => a.area_id));
}
