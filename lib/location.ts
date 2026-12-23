// =============================================================
// lib/location.ts
// =============================================================
// Small helpers that decide whether a professional is "near" the
// place a customer searched for. Used by the /services page, its
// filters and the category × area landing pages.
// =============================================================

import type { Region } from "@/lib/constants";

/** Radius applied when a place is searched and no distance filter is chosen */
export const DEFAULT_RADIUS_KM = 60;

/** URL value of the distance filter that switches the radius off */
export const ANY_DISTANCE = "any";

/** Lowercase without accents, so "Αθηνα" and "Αθήνα" compare as equal */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/**
 * Text comparison, for when coordinates are missing on either side.
 * Only the first part of each value counts:
 * "Γλυφάδα, Αττική, Ελλάδα" is compared as "γλυφαδα".
 */
export function isSamePlace(city: string | null, location: string): boolean {
  const a = normalize((city ?? "").split(",")[0]);
  const b = normalize(location.split(",")[0]);
  return a !== "" && a === b;
}

/**
 * City names that belong to a region, for matching the free-text
 * `professionals.city` column. The region's own name is not enough:
 * professionals in "Αττική" write "Αθήνα" or "Γλυφάδα" as their city.
 */
export function getRegionCityNames(region: Region): string[] {
  const names = region.municipalities
    .flatMap((m) => m.areas.map((a) => a.name))
    // "Κέντρο" exists in every city, so it says nothing about the region
    .filter((name) => name !== "Κέντρο");
  return [region.name, ...(region.name === "Αττική" ? ["Αθήνα"] : []), ...names];
}

/** Rough lat/lng rectangle around a point; the exact distance is checked afterwards */
export function boundingBox(lat: number, lng: number, km: number) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

/** Distance in km between two points (haversine) */
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * r) / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
