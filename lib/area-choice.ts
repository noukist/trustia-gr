// =============================================================
// lib/area-choice.ts
// =============================================================
// Helpers for choosing areas: find one by typing, and say in a few
// words what is chosen. Used by components/areas/AreaPicker.tsx, the
// registration and the place field of the search.
// =============================================================

import { areasIn, REGIONS, type Area, type Municipality, type Region, type Side } from "@/lib/regions";
import { cityAreas, pointOfPlace } from "@/lib/areas";
import { englishName, placeName } from "@/lib/places";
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

const sound = (text: string) => soundWords(text).join(" ");
/** How a name can sound: in Greek, and in English where that is another word ("Athens") */
const soundsOf = (names: string[]) => names.flatMap((n) => [n, englishName(n) ?? []].flat()).map(sound);

/** Every area once, with the ways it can be written, by sound: greeklish and missing accents work too */
const ALL = REGIONS.flatMap((region) => (region.sides.length > 0 ? region.sides : [undefined]).flatMap((side) =>
  areasIn(side ?? region).map((area) => ({ area, side, region, sounds: soundsOf([area.name, ...area.also]) }))));

/** 0: a name starts with what was typed, 1: a later word of it does, 2: neither */
const rank = (sounds: string[], typed: string) =>
  sounds.some((s) => s.startsWith(typed)) ? 0 : sounds.some((s) => s.includes(` ${typed}`)) ? 1 : 2;

function best<T extends { sounds: string[] }>(list: T[], text: string, max: number): T[] {
  const typed = sound(text);
  if (typed.length < 2) return [];
  return list.map((found) => ({ found, rank: rank(found.sounds, typed) }))
    .filter((f) => f.rank < 2).sort((a, b) => a.rank - b.rank).slice(0, max).map((f) => f.found);
}

/** Areas whose name, or a word of it, starts with what was typed. Best matches first. */
export function findAreas(text: string, added: AddedArea[] = [], max = 8): { area: Pick<Area, "id" | "name">; where: string }[] {
  const own = ALL.map((f) => ({ area: f.area as Pick<Area, "id" | "name">, where: f.side?.name ?? whereIs(f, "el"), sounds: f.sounds }));
  return best([...own, ...added.map((a) => ({ area: a, where: a.place ?? "", sounds: [sound(a.name)] }))], text, max);
}

export interface FoundPlace { id: string; name: string; where: string; lat: number; lng: number }

/** Cities, their sides and all areas, for a customer who types where they are. Names in Greek. */
export const EVERYWHERE: (FoundPlace & { sounds: string[] })[] = [
  ...REGIONS.map((r) => {
    const name = r.id === "attiki" ? "Αθήνα" : r.name;
    const { lat, lng } = cityAreas(r)[0];
    return { id: r.id, name, where: "Ελλάδα", lat, lng, sounds: soundsOf([name]) };
  }),
  ...REGIONS.flatMap((r) => r.sides.map((s) => ({ id: s.id, name: s.name, where: r.name, ...pointOfPlace(s.name)!, sounds: soundsOf([s.name, ...s.also]) }))),
  ...ALL.filter(({ area }) => !area.name.startsWith("Κέντρο ")) // the same as the city
    .map((f) => ({ id: f.area.id, name: f.area.name, where: whereIs(f, "el"), lat: f.area.lat, lng: f.area.lng, sounds: f.sounds })),
];

export function findPlaces(text: string, max = 6): FoundPlace[] {
  return best(EVERYWHERE, text, max);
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
