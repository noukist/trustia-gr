// =============================================================
// lib/known-places.ts
// =============================================================
// Places the site knows without asking Google: the cities of the
// home page map and the areas of our own list (lib/areas.ts).
//   findPlace   "τουμπα" or "Chania" as typed → its name and point
//   nearestName a point → "Τούμπα", to say where "near me" is
// =============================================================

import { REGIONS } from "@/lib/constants";
import { CENTRES } from "@/lib/areas";
import { kmBetween, normalize } from "@/lib/location";

export interface KnownPlace { el: string; en: string; lat: number; lng: number }

/** The cities of the map on the home page */
export const CITIES: KnownPlace[] = [
  { el: "Αθήνα",          en: "Athens",         lat: 37.9838, lng: 23.7275 },
  { el: "Θεσσαλονίκη",    en: "Thessaloniki",   lat: 40.6401, lng: 22.9444 },
  { el: "Πάτρα",          en: "Patras",         lat: 38.2466, lng: 21.7346 },
  { el: "Ηράκλειο",       en: "Heraklion",      lat: 35.3387, lng: 25.1442 },
  { el: "Λάρισα",         en: "Larissa",        lat: 39.6390, lng: 22.4191 },
  { el: "Βόλος",          en: "Volos",          lat: 39.3622, lng: 22.9420 },
  { el: "Ιωάννινα",       en: "Ioannina",       lat: 39.6650, lng: 20.8537 },
  { el: "Καβάλα",         en: "Kavala",         lat: 40.9396, lng: 24.4069 },
  { el: "Αλεξανδρούπολη", en: "Alexandroupoli", lat: 40.8457, lng: 25.8744 },
  { el: "Κοζάνη",         en: "Kozani",         lat: 40.3007, lng: 21.7887 },
  { el: "Λαμία",          en: "Lamia",          lat: 38.8996, lng: 22.4337 },
  { el: "Καλαμάτα",       en: "Kalamata",       lat: 37.0389, lng: 22.1142 },
  { el: "Χανιά",          en: "Chania",         lat: 35.5138, lng: 24.0180 },
  { el: "Ρόδος",          en: "Rhodes",         lat: 36.4341, lng: 28.2176 },
  { el: "Κέρκυρα",        en: "Corfu",          lat: 39.6243, lng: 19.9217 },
  { el: "Μυτιλήνη",       en: "Mytilene",       lat: 39.1100, lng: 26.5547 },
  { el: "Χίος",           en: "Chios",          lat: 38.3680, lng: 26.1358 },
  { el: "Σύρος",          en: "Syros",          lat: 37.4415, lng: 24.9423 },
];

/** "ano-poli" → "Ano Poli": the areas have no English name of their own */
const latin = (id: string) => id.replace(/(^|-)(\w)/g, (_, dash, letter) => (dash ? " " : "") + letter.toUpperCase());

/** Every area of our list with its centre. "Κέντρο" exists in every city and says nothing by itself. */
const AREAS: KnownPlace[] = REGIONS
  .flatMap((r) => r.municipalities.flatMap((m) => m.areas))
  .filter((a) => a.name !== "Κέντρο" && CENTRES[a.id])
  .map((a) => ({ el: a.name, en: latin(a.id), lat: CENTRES[a.id][0], lng: CENTRES[a.id][1] }));

/** Further away than this, the name of a place no longer tells where somebody is */
const NAME_KM = 15;

/** What somebody typed, in Greek or English, with or without accents. Cities first. */
export function findPlace(typed: string): KnownPlace | null {
  const wanted = normalize(typed.split(",")[0]);
  return [...CITIES, ...AREAS].find((p) => normalize(p.el) === wanted || normalize(p.en) === wanted) ?? null;
}

/** The closest place we know by name, or null when there is none around */
export function nearestName(lat: number, lng: number): KnownPlace | null {
  const km = (p: KnownPlace) => kmBetween(lat, lng, p.lat, p.lng);
  const best = [...CITIES, ...AREAS].reduce((a, b) => (km(b) < km(a) ? b : a));
  return km(best) <= NAME_KM ? best : null;
}
