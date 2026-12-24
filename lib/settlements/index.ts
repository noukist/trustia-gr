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
  sounds: string[];
  /** "corfu", in small letters, for the few with an English name of their own */
  english?: string;
  whereWords: string[];
  /** The same place, by name, is in our own list: a city, a side of it or an area */
  ours: boolean;
}

const sound = (text: string) => soundWords(text).join(" ");

/** The same name closer than this is the same place */
const SAME_KM = 8;

/** Read once per server, on the first question. The most people first. */
let list: Known[] | undefined;
let byId: Map<string, Known> | undefined;
function all(): Known[] {
  if (list) return list;
  const where = data.where.map((name) => ({ name, words: soundWords(name.replace(/^(Δήμος|Νομός) /, "")) }));
  const own = new Map<string, FoundPlace[]>();
  for (const place of EVERYWHERE) for (const s of place.sounds) own.set(s, [...(own.get(s) ?? []), place]);
  list = data.places.map((row) => {
    const [id, name, at, latText, lngText, , others] = row.split("|");
    const lat = Number(latText), lng = Number(lngText);
    return {
      id: `gn-${id}`, name, english: englishName(name)?.toLowerCase(), where: where[Number(at)].name, whereWords: where[Number(at)].words, lat, lng,
      sounds: [name, ...(others ? others.split(",") : []), englishName(name) ?? []].flat().map(sound),
      ours: (own.get(sound(name)) ?? []).some((p) => kmBetween(p.lat, p.lng, lat, lng) < SAME_KM),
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

/** -1: the English name ("Corfu" also sounds like Κόρμπι), 0: the whole name, 1: it starts so, 2: a later word or an older name does, 3: name and municipality together, null: no */
function rank(s: Known, typed: string, words: string[], written: string): number | null {
  if (s.english === written) return -1;
  const [name] = s.sounds; // the others are older names or other spellings
  if (name === typed) return 0;
  if (name.startsWith(typed)) return 1;
  if (s.sounds.some((n) => n.startsWith(typed) || n.includes(` ${typed}`))) return 2;
  if (words.length < 2) return null;
  // "λακκιά θέρμη": the first word is the village, each other one the village or where it is
  return s.sounds.some((n) => {
    const own = n.split(" ");
    return own[0].startsWith(words[0]) && words.slice(1).every((w) => own.some((o) => o.startsWith(w)) || s.whereWords.some((o) => o.startsWith(w)));
  }) ? 3 : null;
}

/** Villages and towns by the beginning of their name. Those that our own list already has are left out. */
function findSettlements(text: string, max: number): Settlement[] {
  const words = soundWords(text.replace(/δήμος|dimos|νομός|nomos/gi, " ")), typed = words.join(" "), written = text.trim().toLowerCase();
  if (typed.length < 2) return [];
  return all().map((s) => ({ s, rank: rank(s, typed, words, written) }))
    .filter((f): f is { s: Known; rank: number } => f.rank !== null)
    .sort((a, b) => a.rank - b.rank) // equal ones stay in order of size
    .filter(({ s }) => !s.ours)
    .slice(0, max).map(({ s }) => s);
}

/** What to offer somebody who types where they are: our own list first, then the villages */
export function suggestPlaces(text: string, max = 8): FoundPlace[] {
  const villages = findSettlements(text, max);
  const own = findPlaces(text, max - Math.min(villages.length, 3)).map((p) => ({ ...p, id: `own-${p.id}` }));
  return [...own, ...villages].slice(0, max).map(plain);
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
