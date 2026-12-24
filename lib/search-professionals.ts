// =============================================================
// lib/search-professionals.ts
// =============================================================
// Asks the database for one page of search results (migration 170).
// The database filters, sorts and counts; this file only says which
// question to ask. Words and places are understood before, by
// lib/search-words.ts, lib/nearby.ts and lib/places.ts.
// =============================================================

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustRead } from "@/lib/supabase/must-read";
import { areaById } from "@/lib/areas";
import type { Near } from "@/lib/nearby";
import { isSamePlace } from "@/lib/places";
import type { ReviewFacts } from "@/lib/review-facts";
import { settlementById } from "@/lib/settlements";
import { tradeOf } from "@/lib/trades";

export interface FoundProfessional {
  id:              string;
  slug:            string | null;
  first_name:      string;
  last_name:       string;
  avatar_url:      string | null;
  category_id:     string;
  /** Every trade, the main one first */
  category_ids:    string[];
  tier:            string;
  city:            string | null;
  lat:             number | null;
  lng:             number | null;
  rating:          number;
  review_count:    number;
  created_at:      string;
  price_text:      string | null;
  booking_mode:    "contact" | "date" | "full";
  booking_enabled: boolean;
  /** What customers answered with one tap, added up */
  review_facts:    ReviewFacts | null;
  /** Km from the searched point; null when either side has no coordinates */
  distanceKm:      number | null;
  /** Based far away, but chose this area in the dashboard */
  comesHere:       boolean;
  /** Did not choose this place, but goes this close to it (lib/nearby.ts) */
  near:            Near | null;
  /** Has working hours left today */
  openToday:       boolean;
  /** The trade that was searched for, if there was one */
  foundAs:         string | null;
}

export interface Search {
  category?:    string;
  /** Typed text, and the trade it certainly means (findServices) */
  name?:        string;
  trade?:       string;
  point?:       { lat: number; lng: number } | null;
  /** The searched place. Without it nobody is left out for where they are */
  place?:       { name: string; km: number; pickedKm: boolean; areas: string[] } | null;
  /** Id of the searched village, when it is outside our list */
  village?:     string;
  minRating?:   number;
  mode?:        string;
  withReviews?: boolean;
  openToday?:   boolean;
  sort?:        string;
  page?:        number;
  perPage?:     number;
}

export interface Found {
  total:        number;
  /** Without the demo profiles */
  totalReal:    number;
  /** The admin has added this village, so professionals can choose it */
  villageKnown: boolean;
  people:       FoundProfessional[];
}

/** A person as the database sends them */
type Row = Omit<FoundProfessional, "distanceKm" | "comesHere" | "near" | "openToday" | "foundAs"> &
  { distance_km: number | null; comes_here: boolean; near_id: string | null; near_km: number | null; open_today: boolean };

export async function searchProfessionals(supabase: SupabaseClient, s: Search): Promise<Found> {
  // Without coordinates on either side only the name of the city is left, and only the site knows every spelling
  let cities: string[] = [];
  if (s.place) {
    const { data, error } = await supabase.rpc("professional_cities", { p_without_point: !!s.point }, { get: true });
    mustRead("cities of the professionals", error);
    cities = ((data ?? []) as string[]).filter((city) => isSamePlace(city, s.place!.name));
  }

  // Empty values are left out: the database then uses its own default, "does not matter"
  const question = {
    p_category:     s.category  || undefined,
    p_name:         s.name      || undefined,
    p_trade:        s.trade     || undefined,
    p_lat:          s.point?.lat,
    p_lng:          s.point?.lng,
    p_km:           s.place?.km,
    p_picked_km:    s.place?.pickedKm,
    p_areas:        s.place?.areas.length ? s.place.areas : undefined,
    p_village:      s.village   || undefined,
    p_cities:       cities.length ? cities : undefined,
    p_min_rating:   s.minRating || undefined,
    p_mode:         s.mode      || undefined,
    p_with_reviews: s.withReviews,
    p_open_today:   s.openToday,
    p_sort:         s.sort,
    p_page:         s.page && Math.min(s.page, 100_000),
    p_per_page:     s.perPage,
  };
  const { data, error } = await supabase.rpc("search_professionals",
    Object.fromEntries(Object.entries(question).filter(([, v]) => v !== undefined)), { get: true }); // GET: a read, tried again when it fails
  mustRead("professionals of the search", error); // an unread list must not look like "nobody found"

  const found = data as { total: number; total_real: number; village_known: boolean; people: Row[] };
  return {
    total: found.total, totalReal: found.total_real, villageKnown: found.village_known,
    people: found.people.map(({ distance_km, comes_here, near_id, near_km, open_today, ...person }) => ({
      ...person,
      distanceKm: distance_km,
      comesHere:  comes_here,
      near:       near_id === null || near_km === null ? null : { km: near_km, name: (areaById(near_id) ?? settlementById(near_id))?.name ?? "" },
      openToday:  open_today,
      foundAs:    tradeOf(person.category_ids, s.category || s.trade),
    })),
  };
}
