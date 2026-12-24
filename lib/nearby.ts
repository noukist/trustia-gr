// =============================================================
// lib/nearby.ts
// =============================================================
// Who comes up for a place that few or none have chosen.
//
//   A customer searches in Λακκιά, a village that is not in our list. Nobody
//   can have chosen it, but somebody goes to Θέρμη, 4 km away: they are
//   shown, with that distance written on the card.
//
// THE RULE, after the one of lib/areas.ts
//   1. Those who chose the place itself.
//   2. A professional who goes no further than LIMIT km from it: "near".
//      The limit is the admin's setting near_areas_km (10, 0 switches it off).
//        • Place outside our list: always, and the closest come first. Their
//          base counts too, since they could not say that they go there.
//        • Area of our list: only while fewer than ENOUGH people come there,
//          in a group of their own. Whoever left it out had seen it, so
//          in the middle of Athens nobody comes up for a side they left out.
//   Nobody chose anything: up to 60 km from the base, as before.
// =============================================================

import "server-only";
import { areaById, areasOfPlace, areasOfVillage, listedAreas, pointOfPlace } from "@/lib/areas";
import { kmBetween } from "@/lib/location";
import { fullName, settlementById, settlementsNamed, type Settlement } from "@/lib/settlements";

export const NEAR_SETTING = "near_areas_km";
const NEAR_KM = 10;
/** With this many who come to an area, the ones nearby are not needed */
export const ENOUGH = 3;

/** The setting as the admin typed it, or 10 */
export function nearLimit(value: unknown): number {
  const km = typeof value === "string" ? parseFloat(value) : value;
  return typeof km === "number" && Number.isFinite(km) && km >= 0 ? Math.min(km, 60) : NEAR_KM;
}

export interface SearchedPlace {
  point:   { lat: number; lng: number } | null;
  /** Ids that professionals may have chosen for this place */
  areas:   string[];
  /** One area or village: goes along to the booking. Null for a city, a side, or a bare position */
  id:      string | null;
  /** The village, when it is not one of our areas */
  village: Settlement | null;
  /** The name stands for several villages: the visitor says which */
  several: Settlement[];
}

/** What the address of a results page says about the place */
export function searchedPlace({ name, lat, lng, placeId }: { name: string; lat: number | null; lng: number | null; placeId: string }): SearchedPlace {
  const point = lat !== null && lng !== null ? { lat, lng } : null;
  const ofVillage = (s: Settlement): SearchedPlace => {
    const areas = areasOfVillage(s);
    // Its own id too: the admin may have added it (service_areas)
    return { point: { lat: s.lat, lng: s.lng }, areas: [...areas, s.id], id: s.id, village: areas.length === 0 ? s : null, several: [] };
  };

  const picked = settlementById(placeId);
  if (picked) return ofVillage(picked);
  if (point) return { point, areas: areasOfPlace({ name, ...point }), id: areaById(placeId.replace(/^own-/, ""))?.id ?? null, village: null, several: [] };

  // Typed without picking a suggestion: our own list first, then the villages
  const areas = areasOfPlace({ name, lat: null, lng: null });
  if (areas.length > 0 || !name) return { point: pointOfPlace(name), areas, id: areas.length === 1 ? areas[0] : null, village: null, several: [] };
  const same = settlementsNamed(name);
  if (same.length === 1) return ofVillage(same[0]);
  return { point: null, areas: [], id: null, village: null, several: same.slice(0, 6) };
}

export interface Near { km: number; name: string }

/** The place closest to a point, of those somebody chose. Areas the site no longer knows are passed over. */
export function closestChosen(chosen: string[], point: { lat: number; lng: number }): Near | null {
  let best: Near | null = null;
  for (const id of chosen) {
    const place = areaById(id) ?? settlementById(id);
    if (!place) continue;
    const km = kmBetween(point.lat, point.lng, place.lat, place.lng);
    if (!best || km < best.km) best = { km, name: place.name };
  }
  return best;
}

/** Ids of everything one can choose within the limit, to ask the database who chose it */
export function idsWithin(point: { lat: number; lng: number }, km: number, added: string[]): string[] {
  const close = (p: { lat: number; lng: number } | null) => p !== null && kmBetween(point.lat, point.lng, p.lat, p.lng) <= km;
  return [...listedAreas().filter(close).map((a) => a.id), ...added.filter((id) => close(settlementById(id)))];
}

/** How far a job is from where a professional goes; null when it is inside, or nobody can tell */
export function outsideBy(jobPlaceId: string | null, chosen: string[]): { place: string; km: number | null } | null {
  if (!jobPlaceId) return null;
  const area = areaById(jobPlaceId), village = settlementById(jobPlaceId);
  const place = area ?? village;
  if (!place) return null;
  const name = area ? area.name : fullName(village!);
  const same = area ? [area.id] : [village!.id, ...areasOfVillage(village!)];
  if (chosen.length === 0 || chosen.some((id) => same.includes(id))) return { place: name, km: null };
  return { place: name, km: closestChosen(chosen, place)?.km ?? null };
}
