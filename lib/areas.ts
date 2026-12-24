// =============================================================
// lib/areas.ts
// =============================================================
// The areas a professional chooses in the dashboard (table
// professional_areas), and what they mean for a search.
//
// THE RULE
//   • No areas chosen: listed up to DEFAULT_RADIUS_KM from their base.
//   • Areas chosen: where our list of areas (REGIONS) covers the place
//     searched, listed only if they chose an area there, however far
//     their base is. Elsewhere the list cannot say, so the base decides.
//
// Used by /services, the map of the home page and the landing pages
// category × area, so that all three count the same people.
// =============================================================

import { REGIONS } from "@/lib/constants";
import { kmBetween } from "@/lib/location";
import { placeKey } from "@/lib/places";

/** Centre of each area of REGIONS. A new area there needs a line here too, or a search for the place will miss it. */
export const CENTRES: Record<string, [lat: number, lng: number]> = {
  // Θεσσαλονίκη
  "kentro":       [40.636, 22.942], "ano-poli":     [40.644, 22.953], "charilaou":   [40.601, 22.972],
  "toumpa":       [40.613, 22.976], "depo":         [40.594, 22.960], "kalamaria":   [40.583, 22.950],
  "pylaia":       [40.599, 22.986], "chortiatis":   [40.610, 23.102], "panorama":    [40.586, 23.031],
  "thermi":       [40.547, 23.019], "kato-scholari": [40.429, 23.030], "trilofo":    [40.469, 22.972],
  "mikra":        [40.535, 22.990], "vasilika":     [40.480, 23.137], "neapoli":     [40.653, 22.942],
  "sykies":       [40.649, 22.951], "pefka":        [40.660, 22.992], "stavroupoli": [40.669, 22.938],
  "polixni":      [40.667, 22.949], "efkarpia":     [40.688, 22.953], "ampelokipoi": [40.654, 22.922],
  "menemeni":     [40.658, 22.897], "evosmos":      [40.671, 22.908], "kordelio":    [40.673, 22.889],
  "sindos":       [40.670, 22.805], "kalochori":    [40.642, 22.857], "peraia":      [40.499, 22.926],
  "nei-epivates": [40.499, 22.912], "agia-triada":  [40.500, 22.874],
  // Αττική
  "athens-kentro": [37.979, 23.729], "kolonaki":    [37.978, 23.742], "exarchia":    [37.986, 23.735],
  "pagkrati":      [37.968, 23.751], "koukaki":     [37.964, 23.724], "glyfada":     [37.863, 23.758],
  "marousi":       [38.056, 23.808], "kifisia":     [38.074, 23.811], "piraeus":     [37.942, 23.646],
  "peristeri":     [38.015, 23.692],
  // Άλλες πόλεις
  "patra-kentro":  [38.244, 21.734], "irakleio-kentro": [35.339, 25.144], "larisa-kentro": [39.637, 22.418],
  "volos-kentro":  [39.361, 22.942],
  // Καβάλα
  "kavala-kentro": [40.937, 24.412], "kalamitsa":   [40.927, 24.385], "nea-karvali": [40.962, 24.512],
  "krinides":      [41.015, 24.300], "eleftheroupoli": [40.916, 24.255], "chrysoupoli": [40.988, 24.703],
};

/** An address this close to the centre of an area belongs to it, or is next to it */
const NEIGHBOUR_KM = 5;
/** The same name further away is another place: Ηράκλειο exists in Crete and in Attica */
const SAME_NAME_KM = 15;

interface Place { name: string; lat: number | null; lng: number | null }

/** Areas typed together with their city. Areas whose own name has the city in it are not needed here. */
function areaInCity(name: string): string[] {
  const words = name.split(/[\s,]+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    const area = placeKey(words.slice(0, i).join(" ")), city = placeKey(words.slice(i).join(" "));
    const region = REGIONS.find((r) => placeKey(r.name) === city || (r.id === "attiki" && placeKey("Αθήνα") === city));
    const found = region?.municipalities.flatMap((m) => m.areas).filter((a) => placeKey(a.name) === area) ?? [];
    if (found.length > 0) return found.map((a) => a.id);
  }
  return [];
}

/** The areas of our list that a searched place stands for. Empty: the list does not cover it. */
export function areasOfPlace({ name, lat, lng }: Place): string[] {
  const near = (id: string, km: number) => {
    const centre = CENTRES[id];
    return centre !== undefined && lat !== null && lng !== null && kmBetween(lat, lng, centre[0], centre[1]) <= km;
  };
  const known = lat !== null && lng !== null;
  // "Τούμπα Θεσσαλονίκη" and "Κέντρο, Θεσσαλονίκη": an area with its city
  const inCity = areaInCity(name);
  if (inCity.length > 0 && (!known || inCity.some((id) => near(id, SAME_NAME_KM)))) return inCity;
  const wanted = placeKey(name);

  // A whole city: any of its areas will do
  for (const region of REGIONS) {
    const ids   = region.municipalities.flatMap((m) => m.areas.map((a) => a.id));
    const names = [region.name, ...(region.id === "attiki" ? ["Αθήνα"] : [])].map(placeKey);
    if (names.includes(wanted) && (!known || ids.some((id) => near(id, SAME_NAME_KM)))) return ids;
  }

  const areas = REGIONS.flatMap((r) => r.municipalities.flatMap((m) => m.areas));
  // One area by its name. "Κέντρο" exists in every city: without coordinates it says nothing
  const named = areas.filter((a) =>
    placeKey(a.name) === wanted && (known ? near(a.id, SAME_NAME_KM) : wanted !== placeKey("Κέντρο")));
  if (named.length > 0) return named.map((a) => a.id);

  return areas.filter((a) => near(a.id, NEIGHBOUR_KM)).map((a) => a.id);
}

/**
 * Does the professional serve the place? null: their areas do not answer
 * it (none chosen, or a place outside our list), so the base decides.
 */
export function servesPlace(chosen: string[], placeAreas: string[]): boolean | null {
  if (chosen.length === 0 || placeAreas.length === 0) return null;
  return chosen.some((id) => placeAreas.includes(id));
}
