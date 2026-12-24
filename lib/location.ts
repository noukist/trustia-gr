// =============================================================
// lib/location.ts
// =============================================================
// Small helpers that decide whether a professional is "near" the
// place a customer searched for. Used by the /services page, its
// filters and the category × area landing pages.
// =============================================================

/** Radius applied when a place is searched and no distance filter is chosen */
export const DEFAULT_RADIUS_KM = 60;

/** URL value of the distance filter that switches the radius off */
export const ANY_DISTANCE = "any";

/** Lowercase without accents, so "Αθηνα" and "Αθήνα" compare as equal */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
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
