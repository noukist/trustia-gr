// =============================================================
// lib/areas.ts
// =============================================================
// The areas a professional chooses in the dashboard (table
// professional_areas), and what they mean for a search.
//
// THE RULE
//   • No areas chosen: listed up to DEFAULT_RADIUS_KM from their base.
//   • Areas chosen: where our list of areas (REGIONS) covers the place
//     searched, listed only if they chose an area there, however far
//     their base is. Elsewhere the list cannot say, so the base decides.
//   • A city or a side of it stands for all its areas: one of them is enough.
//
// Used by /services, the map of the home page and the landing pages
// category × area, so that all three count the same people. The database
// has the same rule for "others nearby" (similar_professionals, migration 120).
// =============================================================

import { areasIn, REGIONS, type Area, type Region, type Side } from "@/lib/regions";
import { kmBetween } from "@/lib/location";
import { placeKey } from "@/lib/places";

/** An address further than this from every centre of the list is not covered by it */
const REACH_KM = 5;
/** Besides the nearest area count those almost as near: addresses lie between two of them */
const ALMOST_KM = 1;
/** The same name further away is another place: Αμπελόκηποι exists in Athens and in Thessaloniki */
const SAME_NAME_KM = 15;

interface Place { name: string; lat: number | null; lng: number | null }

const ALL_AREAS = REGIONS.flatMap(areasIn);
const ids = (areas: Area[]) => areas.map((a) => a.id);
const kmTo = (area: Area, lat: number, lng: number) => kmBetween(lat, lng, area.lat, area.lng);

/**
 * The city itself: "Θεσσαλονίκη" does not mean the villages of Λαγκαδάς,
 * and whoever chose only those must not come up for it.
 */
export function cityAreas(region: Region): Area[] {
  return region.sides.length > 0 ? region.sides.filter((s) => s.inCity).flatMap(areasIn) : areasIn(region);
}

const sideKeys = (side: Side) => [side.name, side.nameEn, ...side.also].map(placeKey);

/** Areas typed together with their city. Areas whose own name has the city in it are not needed here. */
function areaInCity(name: string): Area[] {
  const words = name.split(/[\s,]+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    const area = placeKey(words.slice(0, i).join(" ")), city = placeKey(words.slice(i).join(" "));
    const region = REGIONS.find((r) => placeKey(r.name) === city || (r.id === "attiki" && placeKey("Αθήνα") === city));
    const found = region ? areasIn(region).filter((a) => placeKey(a.name) === area) : [];
    if (found.length > 0) return found;
  }
  return [];
}

/** What a name says without coordinates. More than one meaning: all of them. */
function areasByName(name: string): Area[][] {
  const inCity = areaInCity(name);
  if (inCity.length > 0) return [inCity];
  const wanted = placeKey(name);

  // A whole city or a side of it: any of its areas will do
  for (const region of REGIONS) {
    if (region.id === "attiki" && wanted === placeKey("Αθήνα")) return [cityAreas(region)];
    // "Αττική" is the whole region, the other names are cities
    if (wanted === placeKey(region.name)) return [region.id === "attiki" ? areasIn(region) : cityAreas(region)];
    const side = region.sides.find((s) => sideKeys(s).includes(wanted));
    if (side) return [areasIn(side)];
  }
  return ALL_AREAS.filter((a) => placeKey(a.name) === wanted).map((a) => [a]);
}

/** The areas of our list that a searched place stands for. Empty: the list does not cover it. */
export function areasOfPlace({ name, lat, lng }: Place): string[] {
  const meant = areasByName(name);
  if (lat === null || lng === null) {
    // "Κέντρο" exists in every city: without coordinates it says nothing
    return placeKey(name) === placeKey("Κέντρο") ? [] : ids(meant.flat());
  }
  const here = meant.filter((areas) => areas.some((a) => kmTo(a, lat, lng) <= SAME_NAME_KM));
  if (here.length > 0) return ids(here.flat());

  const nearest = Math.min(...ALL_AREAS.map((a) => kmTo(a, lat, lng)));
  if (nearest > REACH_KM) return [];
  return ids(ALL_AREAS.filter((a) => kmTo(a, lat, lng) <= nearest + ALMOST_KM));
}

/**
 * Coordinates of a place that was typed without picking a suggestion, so
 * that "Κάτω Σχολάρι" also finds those who are based near it and chose no
 * areas. null: not in our list, or a name that stands for several places.
 */
export function pointOfPlace(name: string): { lat: number; lng: number } | null {
  if (placeKey(name) === placeKey("Κέντρο")) return null;
  const meant = areasByName(name);
  if (meant.length !== 1) return null;
  const areas = meant[0];
  // A side is measured from its middle; a city from its centre, which is its first area
  const isSide = REGIONS.some((r) => r.sides.some((s) => { const own = areasIn(s); return own.length === areas.length && own[0].id === areas[0].id; }));
  if (!isSide) return { lat: areas[0].lat, lng: areas[0].lng };
  const middle = (of: (a: Area) => number) => Math.round((areas.reduce((sum, a) => sum + of(a), 0) / areas.length) * 1000) / 1000;
  return { lat: middle((a) => a.lat), lng: middle((a) => a.lng) };
}

/**
 * Does the professional serve the place? null: their areas do not answer
 * it (none chosen, or a place outside our list), so the base decides.
 */
export function servesPlace(chosen: string[], placeAreas: string[]): boolean | null {
  if (chosen.length === 0 || placeAreas.length === 0) return null;
  return chosen.some((id) => placeAreas.includes(id));
}
