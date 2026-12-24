// =============================================================
// lib/area-choice.ts
// =============================================================
// Helpers for choosing areas: find one by typing, and say in a few
// words what is chosen. Used by components/areas/AreaPicker.tsx, the
// registration and the place field of the search.
// =============================================================

import { areasIn, REGIONS, type Area, type Region, type Side } from "@/lib/regions";
import { cityAreas, pointOfPlace } from "@/lib/areas";
import { placeName } from "@/lib/places";
import { soundWords } from "@/lib/search-words";

export interface FoundArea { area: Area; side?: Side; region: Region }

const sound = (text: string) => soundWords(text).join(" ");

/** Every area once, with the ways it can be written, by sound: greeklish and missing accents work too */
const ALL = REGIONS.flatMap((region) => (region.sides.length > 0 ? region.sides : [undefined]).flatMap((side) =>
  areasIn(side ?? region).map((area) => ({ area, side, region, sounds: [area.name, ...area.also].map(sound) }))));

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
export function findAreas(text: string, max = 8): FoundArea[] {
  return best(ALL, text, max);
}

export interface FoundPlace { id: string; name: string; where: string; lat: number; lng: number }

/** Cities, their sides and all areas, for a customer who types where they are. Names in Greek. */
const EVERYWHERE: (FoundPlace & { sounds: string[] })[] = [
  ...REGIONS.map((r) => {
    const name = r.id === "attiki" ? "Αθήνα" : r.name;
    const { lat, lng } = cityAreas(r)[0];
    return { id: r.id, name, where: "Ελλάδα", lat, lng, sounds: [sound(name)] };
  }),
  ...REGIONS.flatMap((r) => r.sides.map((s) => ({ id: s.id, name: s.name, where: r.name, ...pointOfPlace(s.name)!, sounds: [s.name, ...s.also].map(sound) }))),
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
export function describeChoice(chosen: Set<string>, locale: string): string {
  const en = locale === "en";
  const parts = REGIONS.flatMap((r): (Side | Region)[] => (r.sides.length > 0 ? r.sides : [r]));
  return parts.flatMap((part) => {
    const areas = areasIn(part), here = areas.filter((a) => chosen.has(a.id));
    if (here.length === 0) return [];
    const name = placeName(part.name, locale);
    if (areas.length === 1) return [name];
    if (here.length === areas.length) return [`${name} (${en ? "all" : "όλες"})`];
    if (here.length <= 3) return [here.map((a) => placeName(a.name, locale)).join(", ")];
    return [`${name} (${here.length} ${en ? "of" : "από"} ${areas.length})`];
  }).join(", ");
}
