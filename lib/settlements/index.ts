// =============================================================
// lib/settlements/index.ts
// =============================================================
// Every village, town and neighbourhood of Greece with its position:
// 13,500 places from GeoNames (CC BY 4.0, named in the footer), made by
// tools/settlements.mts.
//
// ONLY FOR THE SERVER. The list is 800 KB, so a page must never carry it.
// The browser asks /api/villages instead.
//
// Our own list (lib/regions.ts) is what professionals choose from. This one
// is what a CUSTOMER can type. The id of a village outside our list is
// "gn-735492" everywhere: in addresses, in bookings.job_place_id and, once
// the admin adds it, in service_areas and professional_areas.
// =============================================================

import "server-only";
import data from "./data.json";
import { EVERYWHERE, findPlaces, type FoundPlace } from "@/lib/area-choice";
import { kmBetween } from "@/lib/location";
import { areaById, listedAreas } from "@/lib/areas";
import { almost, matching, namesOf, otherReadings, type Names } from "@/lib/place-match";
import { englishName } from "@/lib/places";
import { soundWords } from "@/lib/search-words";

export interface Settlement {
  /** "gn-" and the number of GeoNames, which never changes */
  id: string;
  name: string;
  /** "Δήμος Θέρμης": many villages share a name */
  where: string;
  lat: number;
  lng: number;
}
interface Known extends Settlement {
  people: number;
  /** Its name today, for whoever is still typing */
  names: Names;
  /** That name and older ones, by sound: they count only when typed in full */
  sounds: string[];
  whereWords: string[];
  /** The same place, by name, is in our own list: a city, a side of it or an area */
  ours: boolean;
}

const sound = (text: string) => soundWords(text).join(" ");

/** What everybody says, and no official list has */
const NICKNAMES: Record<string, string[]> = { "Ιωάννινα": ["Γιάννενα", "Γιάννινα"] };

/** "Νέον Ρύσιον" and "Νέο Ρύσιο" are one name */
const modern = (heard: string) => heard.replace(/n(?= |$)/g, "");

/** The same name closer than this is the same place */
const SAME_KM = 8;

/** Read once per server, on the first question. The most people first. */
let list: Known[] | undefined;
let byId: Map<string, Known> | undefined;
function all(): Known[] {
  if (list) return list;
  const where = data.where.map((name) => ({ name, words: soundWords(name.replace(/^(Δήμος|Νομός) /, "")) }));
  const own = new Map<string, FoundPlace[]>();
  for (const place of EVERYWHERE) for (const s of [...place.names.sounds, ...place.names.also].map(modern)) own.set(s, [...(own.get(s) ?? []), place]);
  list = data.places.map((row) => {
    const [id, name, at, latText, lngText, people, others] = row.split("|");
    const lat = Number(latText), lng = Number(lngText);
    return {
      id: `gn-${id}`, name, where: where[Number(at)].name, whereWords: where[Number(at)].words, lat, lng,
      names: namesOf(name, NICKNAMES[name], where[Number(at)].words), people: Number(people),
      sounds: [name, ...(others ? others.split(",") : []), englishName(name) ?? []].flat().map(sound),
      ours: (own.get(modern(sound(name))) ?? []).some((p) => kmBetween(p.lat, p.lng, lat, lng) < SAME_KM),
    };
  });
  byId = new Map(list.map((s) => [s.id, s]));
  return list;
}

/** Without the words we compare with, which nobody else needs */
const plain = ({ id, name, where, lat, lng }: Settlement): Settlement => ({ id, name, where, lat, lng });

/** "Λακκιά, Δήμος Θέρμης" */
export const fullName = ({ name, where }: { name: string; where: string }) => (where ? `${name}, ${where}` : name);

export function settlementById(id: string): Settlement | null {
  if (!/^gn-\d{1,9}$/.test(id)) return null;
  all();
  const found = byId!.get(id);
  return found ? plain(found) : null;
}

/** Name and position of any place id we hand out: an area of our list, or a village */
export function placeById(id: string): Settlement | null {
  const area = areaById(id.replace(/^own-/, ""));
  return area ? { id: area.id, name: area.name, where: "", lat: area.lat, lng: area.lng } : settlementById(id);
}

/** Villages and towns that fit, those that our own list already has left out. Equal ones: the most people first. */
function findSettlements(text: string): { found: Known; rank: number }[] {
  const now = matching(all(), text), heard = sound(text);
  const before = heard.length < 3 ? [] : all().filter((s) => s.sounds.includes(heard) && !now.some((f) => f.found === s)).map((found) => ({ found, rank: 4 }));
  return [...now, ...before].filter(({ found }) => !found.ours);
}

/** How many live in each place of our own list, so that of equal ones Περιστέρι goes before Περιστερά. Sides have no number: last. */
let sizes: Map<string, number> | undefined;
function sizeOf(own: FoundPlace): number {
  if (!sizes) {
    const byName = new Map<string, Known[]>();
    for (const s of all()) if (s.ours) byName.set(modern(sound(s.name)), [...(byName.get(modern(sound(s.name))) ?? []), s]);
    sizes = new Map(EVERYWHERE.map((p) => [p.id, Math.max(0, ...p.names.sounds.flatMap((n) => byName.get(modern(n)) ?? [])
      .filter((s) => kmBetween(p.lat, p.lng, s.lat, s.lng) < SAME_KM).map((s) => s.people))]));
  }
  return sizes.get(own.id) ?? 0;
}

/** Room kept for villages when our own list alone could fill the suggestions */
const FOR_VILLAGES = 3;

/** What to offer somebody who types where they are. As good a match in our own list goes first. */
export function suggestPlaces(text: string, max = 8): FoundPlace[] {
  let villages = findSettlements(text);
  let own = findPlaces(text).sort((a, b) => a.rank - b.rank || sizeOf(b.found) - sizeOf(a.found));
  if (own.length === 0 && villages.length === 0) {
    for (const reading of otherReadings(text)) if (villages.length === 0) villages = findSettlements(reading);
  }
  if (own.length === 0 && villages.length === 0) { // the last try: one wrong letter
    own = almost(EVERYWHERE, text).map((found) => ({ found, rank: 0 }));
    villages = almost(all(), text).filter((s) => !s.ours).map((found) => ({ found, rank: 1 }));
  }
  return [...own.slice(0, max - Math.min(villages.length, FOR_VILLAGES)).map(({ found, rank }) => ({ found: { ...found, id: `own-${found.id}` }, rank })), ...villages]
    .slice(0, max).sort((a, b) => a.rank - b.rank).map(({ found }) => plain(found));
}

/** Every village with exactly this name ("Λιβάδι" is the name of many), the biggest first */
export function settlementsNamed(text: string): Settlement[] {
  const [name, ...rest] = text.split(",");
  const wanted = sound(name), where = sound(rest.join(" ").replace(/Δήμος|Dimos/i, " "));
  if (wanted.length < 2) return [];
  const same = all().filter((s) => s.sounds.includes(wanted));
  const there = where ? same.filter((s) => s.whereWords.join(" ") === where) : [];
  return (there.length > 0 ? there : same).map(plain);
}

/** The closest place we know by name: what "near me" becomes, so that no address travels further */
export function nearestPlace(lat: number, lng: number): FoundPlace | null {
  const km = (p: { lat: number; lng: number }) => kmBetween(lat, lng, p.lat, p.lng);
  const closest = <T extends { lat: number; lng: number }>(places: readonly T[]) => places.reduce((a, b) => (km(b) < km(a) ? b : a));
  const village = closest(all()), area = closest(listedAreas());
  // An area of our own list is preferred when it is about as near: professionals chose from it
  if (km(area) <= km(village) + 0.5) return { id: `own-${area.id}`, name: area.name, where: "", lat: area.lat, lng: area.lng };
  return km(village) <= 20 ? plain(village) : null; // further than that they are not in Greece
}
