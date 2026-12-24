// =============================================================
// app/api/villages/route.ts
// =============================================================
// Places of Greece for the place field (components/ui/LocationAutocomplete):
//   GET /api/villages?q=λακκ            → { places: up to 8 }
//   GET /api/villages?lat=40.51&lng=23.1 → { places: the closest one }
//   GET /api/villages?id=gn-735492      → { places: that one }
// Answers from our own list and lib/settlements. Asks nobody else and
// keeps nothing. The browser rounds a position to about 1 km before
// sending it, and it is not cached.
// =============================================================

import { NextRequest, NextResponse } from "next/server";
import { nearestPlace, placeById, suggestPlaces } from "@/lib/settlements";

/** What people type here is short; anything longer is not a place */
const MAX_LETTERS = 60;

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.has("lat")) {
    const lat = Number(params.get("lat")), lng = Number(params.get("lng"));
    const ok = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    return NextResponse.json({ places: [ok ? nearestPlace(lat, lng) : null].filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
  }
  const id = params.get("id"), text = params.get("q") ?? "";
  const places = id ? [placeById(id)].filter(Boolean) : text.length <= MAX_LETTERS ? suggestPlaces(text) : [];
  // The list changes only with a new version of the site
  return NextResponse.json({ places }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
