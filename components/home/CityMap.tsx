// =============================================================
// components/home/CityMap.tsx
// =============================================================
// "Where will you find us": counts the professionals around each big
// city and hands them to the 3D map.
//
// Server Component. A city counts everyone the search would list for
// it: same radius, same rules (active, complete, not on vacation, no
// expired subscription). With no professionals at all the section is
// left out.
// =============================================================

import { createPublicClient } from "@/lib/supabase/public";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { boundingBox, DEFAULT_RADIUS_KM, isSamePlace } from "@/lib/location";
import { CATEGORIES } from "@/lib/constants";
import GreeceMap, { type MapCity } from "./GreeceMap";

const CITIES = [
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

/** Names shown for the chosen city; the rest are one click away in the search */
const SHOWN = 3;

/** Distance in km between two points (haversine) */
function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * r) / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export default async function CityMap({ locale }: { locale: string }) {
  const supabase = createPublicClient();
  const now = new Date();
  const hour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000); // whole hours, so that the answer can be kept
  const [{ data, error }, { data: expired }] = await Promise.all([
    fetchAll((from, to) => supabase
      .from("professionals")
      .select("id, slug, first_name, last_name, category_id, city, lat, lng, vacation_start, vacation_end")
      .eq("status",           "active")
      .eq("profile_complete", true)
      .is("deleted_at",       null)
      .order("review_count",  { ascending: false })
      .order("id")
      .range(from, to)),
    supabase
      .from("subscriptions")
      .select("professional_id")
      .eq("payment_status", "verified")
      .lt("ends_at", hour.toISOString()),
  ]);
  if (error) console.error("[CityMap] Supabase error:", error.message);

  const gone = new Set((expired ?? []).map((s) => s.professional_id));
  const people = (data ?? []).filter((p) =>
    !gone.has(p.id) &&
    !(p.vacation_start && p.vacation_end && now >= new Date(p.vacation_start) && now <= new Date(p.vacation_end)));

  const isEl = locale === "el";
  const cities: MapCity[] = CITIES.map((c) => {
    const box  = boundingBox(c.lat, c.lng, DEFAULT_RADIUS_KM);
    const here = people.filter((p) => {
      if (p.lat === null || p.lng === null) return isSamePlace(p.city, c.el);
      return p.lat >= box.minLat && p.lat <= box.maxLat && km(c.lat, c.lng, p.lat, p.lng) <= DEFAULT_RADIUS_KM;
    });
    return {
      name:   isEl ? c.el : c.en,
      lat:    c.lat,
      lng:    c.lng,
      count:  here.length,
      // The search compares Greek city names, so the link always carries the Greek one
      href:   `/services?location=${encodeURIComponent(c.el)}&lat=${c.lat}&lng=${c.lng}`,
      people: here.slice(0, SHOWN).map((p) => {
        const cat = CATEGORIES.find((k) => k.id === p.category_id);
        return {
          slug: p.slug as string,
          name: `${p.first_name} ${p.last_name}`,
          work: cat ? (isEl ? cat.nameEl : cat.nameEn) : "",
        };
      }),
    };
  });

  return cities.some((c) => c.count > 0) ? <GreeceMap cities={cities} /> : null;
}
