// =============================================================
// lib/places.ts
// =============================================================
// Names of places for people who do not read Greek.
//
//   placeName("Χαριλάου, Θεσσαλονίκη", "en")  →  "Charilaou, Thessaloniki"
//   placeKey("Athens") === placeKey("Αθήνα")  →  true
//
// The database keeps a place as the professional typed it, usually in
// Greek. English pages show it in Latin letters: the known English name
// where there is one (NAMES), otherwise the usual way of writing Greek
// letters. Names of people and street addresses stay as they were given.
// =============================================================

import { normalize } from "@/lib/location";

/** Places whose English name is not simply their Greek one in Latin letters */
const NAMES: Record<string, string> = {
  "Ελλάδα": "Greece", "Αθήνα": "Athens", "Αττική": "Attica", "Πειραιάς": "Piraeus", "Πάτρα": "Patras",
  "Ηράκλειο": "Heraklion", "Λάρισα": "Larissa", "Κρήτη": "Crete", "Ρόδος": "Rhodes", "Κέρκυρα": "Corfu",
  "Κόρινθος": "Corinth", "Μυτιλήνη": "Mytilene", "Θήβα": "Thebes", "Κως": "Kos", "Εύβοια": "Evia",
  "Κέντρο": "City centre", "Ντεπώ": "Depo", "Γλυφάδα": "Glyfada",
  "Κέντρο Αθήνας": "Athens city centre", "Κέντρο Βόλου": "Volos city centre", "Κέντρο Ηρακλείου": "Heraklion city centre",
  "Κέντρο Καβάλας": "Kavala city centre", "Κέντρο Λάρισας": "Larissa city centre", "Κέντρο Πάτρας": "Patras city centre",
  // Municipalities: in Greek the name stands in the genitive ("of the Athenians")
  "Δήμος Αθηναίων": "Athens", "Δήμος Αμαρουσίου": "Marousi", "Δήμος Αμπελοκήπων-Μενεμένης": "Ampelokipoi-Menemeni",
  "Δήμος Βόλου": "Volos", "Δήμος Γλυφάδας": "Glyfada", "Δήμος Δέλτα": "Delta", "Δήμος Ευόσμου-Κορδελιού": "Evosmos-Kordelio",
  "Δήμος Ηρακλείου": "Heraklion", "Δήμος Θέρμης": "Thermi", "Δήμος Θερμαϊκού": "Thermaikos", "Δήμος Θεσσαλονίκης": "Thessaloniki",
  "Δήμος Καβάλας": "Kavala", "Δήμος Καλαμαριάς": "Kalamaria", "Δήμος Κηφισιάς": "Kifisia", "Δήμος Λαρισαίων": "Larissa",
  "Δήμος Νέστου": "Nestos", "Δήμος Νεάπολης-Συκεών": "Neapoli-Sykies", "Δήμος Παγγαίου": "Pangaio", "Δήμος Πατρέων": "Patras",
  "Δήμος Παύλου Μελά": "Pavlos Melas", "Δήμος Πειραιά": "Piraeus", "Δήμος Περιστερίου": "Peristeri",
  "Δήμος Πυλαίας-Χορτιάτη": "Pylaia-Chortiatis",
};
const ENGLISH = new Map(Object.entries(NAMES).map(([el, en]) => [normalize(el), en]));

/** Other ways to type the same place, in Latin letters */
const ALSO: Record<string, string> = {
  athina: "athens", attiki: "attica", pireas: "piraeus", peiraias: "piraeus", patra: "patras", iraklio: "heraklion",
  irakleio: "heraklion", heraklio: "heraklion", iraklion: "heraklion", larisa: "larissa", kriti: "crete", rodos: "rhodes", kerkyra: "corfu",
  korinthos: "corinth", mytilini: "mytilene", salonica: "thessaloniki", salonika: "thessaloniki", saloniki: "thessaloniki",
  hania: "chania", xania: "chania", xios: "chios", halkida: "chalkida", kifissia: "kifisia", maroussi: "marousi", toumba: "toumpa",
  centre: "city centre", center: "city centre", "city center": "city centre", kentro: "city centre",
};

const LETTERS: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m",
  ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};
const SOFT = "θκξπσςτφχψ"; // before these, αυ and ευ sound "af" and "ef"

/** Greek letters in Latin ones, the way road signs write them */
function romanize(text: string): string {
  // Whole words, so that a pair at the start (Μπ, Ντ, Γκ) can sound different
  return text.replace(/[\u0370-\u03ff\u1f00-\u1fff]+/g, (word) => {
    // A dieresis keeps two vowels apart: "αϋ" is not "αυ". Marked before the accents go
    const plain = word.normalize("NFD").replace(/([αεοΑΕΟ])([ιυ])\u0301?\u0308/g, "$1|$2").replace(/[\u0300-\u036f]/g, "");
    const low = plain.toLowerCase();
    let out = "";
    for (let i = 0; i < low.length; i++) {
      const two = low.slice(i, i + 2), start = i === 0;
      let add = "", step = 2;
      if (two === "ου") add = "ou";
      else if (two === "αυ" || two === "ευ") add = LETTERS[two[0]] + (i + 2 >= low.length || SOFT.includes(low[i + 2]) ? "f" : "v");
      else if (two === "μπ") add = start ? "b" : "mp";
      else if (two === "ντ") add = start ? "d" : "nt";
      else if (two === "γκ") add = start ? "g" : "gk";
      else if (two === "γγ") add = "ng";
      else { add = LETTERS[low[i]] ?? (low[i] === "|" ? "" : low[i]); step = 1; }
      out += add;
      i += step - 1;
    }
    if (plain.length > 1 && plain === plain.toUpperCase()) return out.toUpperCase();
    return plain[0] === low[0] ? out : out.charAt(0).toUpperCase() + out.slice(1);
  });
}

/** The name to show: as it is on Greek pages, in Latin letters on English ones */
export function placeName(name: string, locale: string): string {
  if (locale !== "en") return name;
  return name.split(",").map((part) => ENGLISH.get(normalize(part)) ?? romanize(part.trim())).join(", ");
}

/** What two names of the same place have in common, whichever language or letters they were typed in. Only the first part counts. */
export function placeKey(name: string): string {
  const key = normalize(placeName(name.split(",")[0], "en"));
  return ALSO[key] ?? key;
}

/**
 * Text comparison, for when coordinates are missing on either side.
 * Only the first part of each value counts, in either alphabet:
 * "Γλυφάδα, Αττική, Ελλάδα" is the same place as "Glyfada".
 */
export function isSamePlace(city: string | null, location: string): boolean {
  const a = placeKey(city ?? "");
  return a !== "" && a === placeKey(location);
}
