// =============================================================
// lib/areaPages.ts
// =============================================================
// The pages "category in a place" (/plumber/kavala): which places
// have one, and which of them search engines may list.
//
//   City   /plumber/thessaloniki
//   Side   /plumber/dytiki-thessaloniki
//   Area   /plumber/tagarades
//
// THE RULE
//   Listed: a page with at least MIN_REAL_PROS real professionals.
//   For a side or an area count only those who chose it by name, and the
//   page must show other people than the page above it (its side, its city)
//   and than the areas before it in the list. Search engines treat many
//   near-identical pages as spam and may push the whole site down for them.
//
// Every page still opens for visitors, so no link breaks, and a page
// becomes listed by itself once enough professionals join.
// Used by app/sitemap.ts and app/[locale]/[category]/[area]/page.tsx,
// so that the two can never disagree.
// =============================================================

import { areasOfPlace, cityAreas, servesPlace } from "@/lib/areas";
import { DEFAULT_RADIUS_KM, kmBetween } from "@/lib/location";
import { placeName } from "@/lib/places";
import { areasIn, REGIONS, type Area, type Region, type Side } from "@/lib/regions";

/** Real (not demo) professionals a page needs before it is listed */
export const MIN_REAL_PROS = 3;

export interface Place {
  /** Last part of the address: the id of a region, a side or an area */
  id:     string;
  kind:   "city" | "side" | "area";
  nameEl: string;
  nameEn: string;
  region: Region;
  /** The side an area lies in; only the big cities have sides */
  side?:  Side;
  /** Choosing one of these areas means serving the place */
  areas:  Area[];
}

const cityPlace = (region: Region): Place =>
  // "Αττική" is the whole region, the other pages are cities
  ({ id: region.id, kind: "city", nameEl: region.name, nameEn: region.nameEn, region, areas: region.id === "attiki" ? areasIn(region) : cityAreas(region) });
const sidePlace = (region: Region, side: Side): Place =>
  ({ id: side.id, kind: "side", nameEl: side.name, nameEn: side.nameEn, region, side, areas: areasIn(side) });
const areaPlaces = (region: Region, side?: Side): Place[] =>
  areasIn(side ?? region).map((a) => ({ id: a.id, kind: "area", nameEl: a.name, nameEn: placeName(a.name, "en"), region, side, areas: [a] }));

/** One page per region: Thessaloniki, Attica, Kavala… */
export const CITY_PLACES: Place[] = REGIONS.map(cityPlace);

/** Every page, from the large places to the small ones */
export const PLACES: Place[] = [
  ...CITY_PLACES,
  ...REGIONS.flatMap((r) => r.sides.map((s) => sidePlace(r, s))),
  ...REGIONS.flatMap((r) => (r.sides.length > 0 ? r.sides.flatMap((s) => areaPlaces(r, s)) : areaPlaces(r))),
];

/** The place behind the last part of the address, or undefined for a 404 */
export function findPlace(id: string): Place | undefined {
  return PLACES.find((p) => p.id === id);
}

/** Links at the bottom: first the larger places around this one, then what lies in it or next to it */
export function nearbyPlaces(place: Place): Place[] {
  const { region, side } = place;
  const around = PLACES.filter((p) => p.region === region && p.id !== place.id);
  const city = around.filter((p) => p.kind === "city"), sides = around.filter((p) => p.kind === "side");
  const inside = around.filter((p) => p.kind === "area" && p.side === side);
  if (place.kind === "city") return sides.length > 0 ? sides : inside;
  if (place.kind === "side") return [...city, ...inside, ...sides];
  return [...sides.filter((p) => p.side === side), ...city, ...inside];
}

/** What the rules below need to know about a professional */
export interface AreaPro { id: string; city: string | null; lat: number | null; lng: number | null; areas: string[] }

const choseIn = (pro: AreaPro, areas: Area[]) => areas.some((a) => pro.areas.includes(a.id));

/**
 * Does a loaded professional serve the place? The rule of lib/areas.ts:
 * chosen areas decide, and without any the distance of the base does.
 */
export function servesAreaPage(pro: AreaPro, place: Place): boolean {
  const serves = servesPlace(pro.areas, place.areas.map((a) => a.id));
  if (serves !== null) return serves;
  if (pro.lat !== null && pro.lng !== null)
    return place.areas.some((a) => kmBetween(pro.lat!, pro.lng!, a.lat, a.lng) <= DEFAULT_RADIUS_KM);
  // No coordinates: the name of their town, if it is in our list
  const base = areasOfPlace({ name: pro.city ?? "", lat: null, lng: null });
  return areasIn(place.region).some((a) => base.includes(a.id));
}

/** May search engines list this page? `pros`: the real professionals of the category. */
export function isListed(place: Place, pros: AreaPro[]): boolean {
  if (place.kind === "city") return pros.filter((p) => servesAreaPage(p, place)).length >= MIN_REAL_PROS;
  /** Who is on a page, written so that two pages can be compared */
  const people = (areas: Area[]) => pros.filter((p) => choseIn(p, areas)).map((p) => p.id).sort().join();
  const own = people(place.areas);
  if (own.split(",").filter(Boolean).length < MIN_REAL_PROS) return false;
  if (own === people(cityPlace(place.region).areas)) return false;
  if (place.kind === "side") return true;
  if (place.side && own === people(areasIn(place.side))) return false;
  const neighbours = areasIn(place.side ?? place.region);
  return neighbours.slice(0, neighbours.findIndex((a) => a.id === place.id)).every((a) => people([a]) !== own);
}

/** The same minimum for the page of a whole category (/services?category=plumber) */
export function isCategoryListed(realPros: number): boolean {
  return realPros >= MIN_REAL_PROS;
}
