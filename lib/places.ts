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

import { areasIn, REGIONS } from "@/lib/regions";
import { normalize } from "@/lib/location";
import { soundWords, wrongLetters } from "@/lib/search-words";

/** Places whose English name is not simply their Greek one in Latin letters */
const NAMES: Record<string, string> = {
  "Ελλάδα": "Greece", "Αθήνα": "Athens", "Αττική": "Attica", "Πειραιάς": "Piraeus", "Πάτρα": "Patras",
  "Ηράκλειο": "Heraklion", "Λάρισα": "Larissa", "Κρήτη": "Crete", "Ρόδος": "Rhodes", "Κέρκυρα": "Corfu",
  "Κόρινθος": "Corinth", "Μυτιλήνη": "Mytilene", "Θήβα": "Thebes", "Κως": "Kos", "Εύβοια": "Evia",
  "Κέντρο": "City centre", "Ντεπώ": "Depo", "Γλυφάδα": "Glyfada",
  "Κέντρο Αθήνας": "Athens city centre", "Κέντρο Βόλου": "Volos city centre", "Κέντρο Ηρακλείου": "Heraklion city centre",
  "Κέντρο Καβάλας": "Kavala city centre", "Κέντρο Λάρισας": "Larissa city centre", "Κέντρο Πάτρας": "Patras city centre",
  "Ηράκλειο Αττικής": "Irakleio (Attica)", "Ύδρα": "Hydra", "Αίγινα": "Aegina",
};
const ENGLISH = new Map([
  ...Object.entries(NAMES),
  // Sides, and municipalities: in Greek their name stands in the genitive ("of the Athenians")
  ...REGIONS.flatMap((r) => [...r.sides, ...r.municipalities]).map((p) => [p.name, p.nameEn]),
].map(([el, en]) => [normalize(el), en]));

/** "Αθήνα" → "Athens", for the few whose English name is a word of its own */
export const englishName = (name: string): string | undefined => NAMES[name];

/** "Πειραιάς" → "Peiraias": the letters, also where there is an English name */
export const latinLetters = (name: string): string => romanize(name);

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

/** A name the way it sounds, without what changes in a sentence: Βόλος, Βόλο, Βόλου and volos are one */
const spoken = (name: string) => soundWords(name).map((w) => w.replace(/s$/, "").replace(/U$/, "o")).join(" ");

/** The English name in small letters, or what stands for it in ALSO */
function writtenKey(name: string): string {
  const key = normalize(placeName(name, "en"));
  return ALSO[key] ?? key;
}

/** The places we know, by sound: every spelling leads to the same key. A sound that means two places leads to none. */
const KNOWN = new Map<string, string>();
{
  const names = [
    ...REGIONS.flatMap((r) => [r.name, ...r.sides.map((s) => s.name), ...areasIn(r).map((a) => a.name)]),
    ...Object.entries(NAMES).flat(), ...Object.keys(ALSO), ...Object.values(ALSO),
  ];
  const unclear = new Set<string>();
  for (const name of names) {
    const sound = spoken(name), key = writtenKey(name);
    if (KNOWN.has(sound) && KNOWN.get(sound) !== key) unclear.add(sound);
    KNOWN.set(sound, key);
  }
  // Other names of the same place lead to its key: Ρετζίκι is Πεύκα
  for (const { name, also } of REGIONS.flatMap((r) => [...r.sides, ...areasIn(r)])) for (const other of also) {
    if (KNOWN.has(spoken(other)) && KNOWN.get(spoken(other)) !== writtenKey(name)) unclear.add(spoken(other));
    KNOWN.set(spoken(other), writtenKey(name));
  }
  for (const sound of unclear) KNOWN.delete(sound);
}
const KNOWN_KEYS = new Set(KNOWN.values());

/** A place we know, with at most one wrong letter in a long name. Undefined: none, or more than one. */
function knownPlace(sound: string): string | undefined {
  const exact = KNOWN.get(sound);
  if (exact || sound.length < 7) return exact; // short names of different places differ by one letter
  const near = new Set([...KNOWN].filter(([s]) => s[0] === sound[0] && wrongLetters(s, sound) === 1).map(([, key]) => key));
  return near.size === 1 ? [...near][0] : undefined;
}

/**
 * What two names of the same place have in common, whichever language or
 * letters they were typed in, also with a small mistake: "Θεσαλονίκη",
 * "thessalonikh". Only the first part counts. Not for showing.
 */
export function placeKey(name: string): string {
  const first = name.split(",")[0];
  let key = answered.get(first);
  if (key === undefined) {
    if (answered.size >= 2000) answered.clear(); // visitors can type anything: do not grow for ever
    answered.set(first, (key = findKey(first)));
  }
  return key;
}
/** A search compares the same few names with every professional, so answers are kept */
const answered = new Map<string, string>();

function findKey(first: string): string {
  const key = writtenKey(first);
  if (KNOWN_KEYS.has(key)) return key;
  const sound = spoken(first);
  // "Άνω Τούμπα" is in Τούμπα; "Άνω Πόλη" is a name of its own and was found above
  return knownPlace(sound) ?? knownPlace(sound.replace(/^(ano|kato) /, "")) ?? sound;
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
