// =============================================================
// lib/area-choice.ts
// =============================================================
// Helpers for choosing areas: find one by typing, and say in a few
// words what is chosen. Used by components/areas/AreaPicker.tsx, the
// registration and the place field of the search.
// =============================================================

import { areasIn, REGIONS, type Area, type Municipality, type Region, type Side } from "@/lib/regions";
import { cityAreas, pointOfPlace } from "@/lib/areas";
import { almost, matching, namesOf, otherReadings, type Names } from "@/lib/place-match";
import { isSamePlace, placeName } from "@/lib/places";
import { soundWords } from "@/lib/search-words";

export interface FoundArea { area: Area; side?: Side; region: Region }

/** A village the admin added (service_areas, migration 121) */
export interface AddedArea { id: string; region: string; side: string | null; name: string; place: string | null; lat: number; lng: number }

/** One row of the picker: a side of a big city, a whole smaller city, or a municipality elsewhere */
export interface Part { id: string; name: string; municipalities: Municipality[] }
export interface Tab { id: string; name: string; parts: Part[] }

/** What a professional can choose from: our own list, and the added villages each in its place */
export function tabsWith(added: AddedArea[]): Tab[] {
  /** Added villages by municipality */
  const groups = (list: AddedArea[]): Municipality[] => [...new Set(list.map((a) => a.place ?? ""))].sort().map((place) => ({
    id: `added-${place}`, name: place || "Άλλα χωριά", nameEn: place ? placeName(place, "en") : "Other villages", regionId: list[0].region,
    areas: list.filter((a) => (a.place ?? "") === place).map((a) => ({ id: a.id, name: a.name, municipalityId: `added-${place}`, lat: Number(a.lat), lng: Number(a.lng), also: [] })),
  }));
  const extend = (part: Part, list: AddedArea[]): Part => (list.length === 0 ? part : { ...part, municipalities: [...part.municipalities, ...groups(list)] });
  const big = REGIONS.filter((r) => r.sides.length > 0), small = REGIONS.filter((r) => r.sides.length === 0);
  const elsewhere = added.filter((a) => !REGIONS.some((r) => r.id === a.region));
  return [
    ...big.map((r) => ({ id: r.id, name: r.name, parts: r.sides.map((s) => extend(s, added.filter((a) => a.side === s.id))) })),
    { id: "other", name: "Άλλες πόλεις", parts: [
      ...small.map((r) => extend(r, added.filter((a) => a.region === r.id))),
      ...groups(elsewhere).map((m) => ({ id: m.id, name: m.name, municipalities: [m] })),
    ] },
  ];
}

/** Every area once, with the ways it can be written (lib/place-match.ts) */
const ALL = REGIONS.flatMap((region) => (region.sides.length > 0 ? region.sides : [undefined]).flatMap((side) => (side ?? region).municipalities.flatMap((m) =>
  m.areas.map((area) => ({ area, side, region, names: namesOf(area.name, area.also, [region.name, side?.name ?? "", m.name, side?.inCity && region.id === "attiki" ? "Αθήνα" : ""].flatMap(soundWords)) })))));

/** What the text finds, or when that is nothing the other ways to read the same keys */
function best<T extends { names: Names }>(list: T[], text: string): { found: T; rank: number }[] {
  for (const reading of [text, ...otherReadings(text)]) {
    const found = matching(list, reading);
    if (found.length > 0) return found;
  }
  return [];
}

/** Areas whose name, or a word of it, starts with what was typed. Best matches first. */
export function findAreas(text: string, added: AddedArea[] = [], max = 8): { area: Pick<Area, "id" | "name">; where: string }[] {
  const own = ALL.map((f) => ({ area: f.area as Pick<Area, "id" | "name">, where: f.side?.name ?? whereIs(f, "el"), names: f.names }));
  const all = [...own, ...added.map((a) => ({ area: a, where: a.place ?? "", names: namesOf(a.name, [], soundWords(a.place ?? "")) }))];
  const found = best(all, text).map((f) => f.found);
  return (found.length > 0 ? found : almost(all, text)).slice(0, max);
}

export interface FoundPlace { id: string; name: string; where: string; lat: number; lng: number }

/** Cities, areas and sides, for a customer who types where they are. Names in Greek. Sides last: "Θέρμη" goes before "Θέρμη και χωριά" */
export const EVERYWHERE: (FoundPlace & { names: Names })[] = [
  ...REGIONS.map((r) => {
    const name = r.id === "attiki" ? "Αθήνα" : r.name;
    const { lat, lng } = cityAreas(r)[0];
    return { id: r.id, name, where: "Ελλάδα", lat, lng, names: namesOf(name, r.id === "thessaloniki" ? ["Σαλονίκη"] : []) };
  }),
  ...ALL.filter(({ area }) => !area.name.startsWith("Κέντρο ")) // the same as the city
    .map((f) => ({ id: f.area.id, name: f.area.name, where: whereIs(f, "el"), lat: f.area.lat, lng: f.area.lng, names: f.names })),
  ...REGIONS.flatMap((r) => r.sides.map((s) => ({ id: s.id, name: s.name, where: r.name, ...pointOfPlace(s.name)!, names: namesOf(s.name, s.also) }))),
];

export function findPlaces(text: string): { found: FoundPlace; rank: number }[] {
  return best(EVERYWHERE, text);
}

/**
 * The one place that was typed in full, or null when several share the name.
 * Of several, the only one of our own list wins: the results page reads a
 * typed name the same way (searchedPlace in lib/nearby.ts).
 */
export function sureOf(places: FoundPlace[], typed: string): FoundPlace | null {
  const same = places.filter((p) => isSamePlace(p.name, typed)), own = same.filter((p) => p.id.startsWith("own-"));
  return same.length === 1 ? same[0] : own.length === 1 ? own[0] : null;
}

/** Where a found area is, for the second line: "Θεσσαλονίκη", "Αθήνα" */
export function whereIs({ side, region }: FoundArea, locale: string): string {
  // Suburbs of Athens are in "Αθήνα" for everyone; Μέγαρα is in "Αττική"
  return placeName(region.id === "attiki" && side?.inCity ? "Αθήνα" : region.name, locale);
}

/** "Δυτική Θεσσαλονίκη (όλη), Θέρμη και χωριά (3 από 14)" */
export function describeChoice(chosen: Set<string>, locale: string, added: AddedArea[] = []): string {
  const en = locale === "en";
  return tabsWith(added).flatMap((t) => t.parts).flatMap((part) => {
    const areas = areasIn(part), here = areas.filter((a) => chosen.has(a.id));
    if (here.length === 0) return [];
    const name = placeName(part.name, locale);
    if (areas.length === 1) return [name];
    if (here.length === areas.length) return [`${name} (${en ? "all" : "όλες"})`];
    if (here.length <= 3) return [here.map((a) => placeName(a.name, locale)).join(", ")];
    return [`${name} (${here.length} ${en ? "of" : "από"} ${areas.length})`];
  }).join(", ");
}
