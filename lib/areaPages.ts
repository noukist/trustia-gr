// =============================================================
// lib/areaPages.ts
// =============================================================
// The pages "category in a place" (/plumber/kavala): which places
// have one, and which of them search engines may list.
//
// THE RULE
//   Listed: a CITY page with at least MIN_REAL_PROS real professionals.
//   Not listed: neighbourhood pages, because all neighbourhoods of a
//   city show the same people, and city pages with fewer people.
//   Search engines treat many near-identical pages as spam and may
//   push the whole site down for them.
//
// Every page still opens for visitors, so no link breaks, and a city
// page becomes listed by itself once enough professionals join.
// Used by app/sitemap.ts and app/[locale]/[category]/[area]/page.tsx,
// so that the two can never disagree.
// =============================================================

import { REGIONS, type Region } from "@/lib/constants";
import { getRegionCityNames } from "@/lib/location";

/** Real (not demo) professionals a city page needs before it is listed */
export const MIN_REAL_PROS = 3;

export interface Place {
  /** Last part of the address: a region id (city page) or an area id */
  id:     string;
  nameEl: string;
  nameEn: string;
  region: Region;
  isCity: boolean;
}

const cityPlace = (region: Region): Place =>
  ({ id: region.id, nameEl: region.name, nameEn: region.nameEn, region, isCity: true });

/** One page per region: Thessaloniki, Attica, Kavala… */
export const CITY_PLACES: Place[] = REGIONS.map(cityPlace);

/** Neighbourhoods have only a Greek name in lib/constants.ts */
const areaPlaces = (region: Region): Place[] =>
  region.municipalities.flatMap((m) => m.areas)
    .map((a) => ({ id: a.id, nameEl: a.name, nameEn: a.name, region, isCity: false }));

/** The place behind the last part of the address, or undefined for a 404 */
export function findPlace(id: string): Place | undefined {
  return CITY_PLACES.find((p) => p.id === id)
    ?? REGIONS.flatMap(areaPlaces).find((p) => p.id === id);
}

/** Links at the bottom: from a city to its neighbourhoods, from a neighbourhood to its city first */
export function nearbyPlaces(place: Place): Place[] {
  const areas = areaPlaces(place.region).filter((p) => p.id !== place.id);
  return place.isCity ? areas : [cityPlace(place.region), ...areas];
}

export function isListed(place: Place, realPros: number): boolean {
  return place.isCity && realPros >= MIN_REAL_PROS;
}

/** The same rule for the page of a whole category (/services?category=plumber) */
export function isCategoryListed(realPros: number): boolean {
  return realPros >= MIN_REAL_PROS;
}

/** PostgREST `.or()` filter: professionals whose free-text city lies in this region */
export function regionFilter(region: Region): string {
  return getRegionCityNames(region).map((name) => `city.ilike."%${name}%"`).join(",");
}

/** The areas that a professional can choose for this place: all of the city's, or the one */
export function placeAreaIds(place: Place): string[] {
  return place.isCity ? areaPlaces(place.region).map((p) => p.id) : [place.id];
}

/**
 * Does a loaded professional serve the place? The rule of lib/areas.ts:
 * chosen areas decide, and without any the city of the base does.
 */
export function servesAreaPage(pro: { city: string | null; areas: string[] }, place: Place): boolean {
  if (pro.areas.length > 0) return placeAreaIds(place).some((id) => pro.areas.includes(id));
  const text = (pro.city ?? "").toLowerCase();
  return getRegionCityNames(place.region).some((name) => text.includes(name.toLowerCase()));
}
