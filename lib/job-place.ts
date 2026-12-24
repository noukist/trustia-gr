// =============================================================
// lib/job-place.ts
// =============================================================
// What a professional reads about the place of a request:
//   "Λακκιά, Δήμος Θέρμης · 4 χλμ έξω από τις περιοχές σου"
// Distances are between centres of places, so they are rounded and said
// as "about". Server only, like the list of villages.
// =============================================================

import "server-only";
import { outsideBy } from "@/lib/nearby";
import { placeName } from "@/lib/places";

export interface JobPlaceLine { place: string; outside: string | null }

export function jobPlaceLine(areaId: string | null, chosen: string[], locale: string): JobPlaceLine | null {
  const job = outsideBy(areaId, chosen);
  if (!job) return null;
  const place = placeName(job.place, locale);
  if (job.km === null) return { place, outside: null };
  const km = Math.max(1, Math.round(job.km));
  return { place, outside: locale === "en" ? `outside your areas, about ${km} km from the nearest` : `έξω από τις περιοχές σου, περίπου ${km} χλμ από την πιο κοντινή` };
}
