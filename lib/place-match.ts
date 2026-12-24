// =============================================================
// lib/place-match.ts
// =============================================================
// Which places somebody means while still typing. One rule for our own
// areas (lib/area-choice.ts) and for the villages (lib/settlements).
//
//   "ΘΕ", "the", "8e"        →  Θεσσαλονίκη, Θέρμη
//   "τουμ", "toum", "tum"    →  Τούμπα
//   "τηε", "uer"             →  Θέρμη: the keyboard was in the other language
//   "θέρμη θεσσαλονίκης"     →  Θέρμη: the second word says where it is
//
// A name is compared by its LETTERS and by its SOUND. Sound alone is not
// enough for half a word: μπ sounds as one letter, so "τουμ" is not the
// beginning of the sound of "Τούμπα". Letters alone would miss greeklish.
// =============================================================

import { normalize } from "@/lib/location";
import { englishName, latinLetters } from "@/lib/places";
import { soundWords, wrongLetters } from "@/lib/search-words";

export interface Names {
  /** Small letters without accents, in Greek and in Latin ones */
  spelled: string[];
  sounds:  string[];
  /** Other names of the same place, as in sounds. Half of one ("αμ" of Αμαρούσιο) counts little: the list shows another name */
  also:    string[];
  /** Words, by sound, that say where it is: the city, its side, the municipality */
  where:   string[];
}

const sound   = (text: string) => soundWords(text).join(" ");
const letters = (text: string) => normalize(text).replace(/ς/g, "σ").replace(/[^a-zα-ω0-9]+/g, " ").trim();

/** @param where already by sound, because thousands of villages share a few hundred municipalities */
export function namesOf(name: string, also: string[] = [], where: string[] = []): Names {
  const english = englishName(name), all = [name, latinLetters(name), ...(english ? [english] : [])];
  return {
    spelled: [...new Set(all.map(letters))],
    sounds:  [...new Set([name, ...(english ? [english] : [])].map(sound))],
    also:    also.flatMap((n) => [n, englishName(n) ?? n]).map(sound),
    where,
  };
}

interface Typed { spelled: string; sound: string; words: string[] }
const typedAs = (text: string): Typed => {
  const words = soundWords(text.replace(/(^|\s)(δήμος|δημος|dimos|νομός|νομος|nomos)(?=\s|$)/gi, " "));
  return { spelled: letters(text), sound: words.join(" "), words };
};

/** "Θεσσαλονίκης" is "of Θεσσαλονίκη": the ending says nothing about which place it is */
const stem = (word: string) => (word.length > 4 ? word.replace(/[aeioU]?[sn]?$/, "") : word);

/** Lower is better, null is "not this one" */
function rank(names: Names, typed: Typed): number | null {
  const { spelled, sound: heard, words } = typed;
  if (names.spelled.includes(spelled)) return 0;
  if (names.sounds.includes(heard) || names.also.includes(heard)) return 1;
  if (names.spelled.some((n) => n.startsWith(spelled))) return 2;
  if (heard.length >= 4 && names.also.some((n) => n.startsWith(heard))) return 2; // "σαλον" is Θεσσαλονίκη
  if (names.spelled.some((n) => n.includes(` ${spelled}`))) return 4;
  if (heard.length < 2) return null; // "ch" is one sound: too little to go by
  if (names.sounds.some((n) => n.startsWith(heard))) return 3;
  if ([...names.sounds, ...names.also].some((n) => n.startsWith(heard) || n.includes(` ${heard}`))) return 4;
  // The first words are the name, or its beginning, and each of the rest says where
  for (let k = words.length - 1; k > 0; k--) {
    const name = words.slice(0, k).join(" ");
    if (name.length > 1 && names.sounds.some((n) => n.startsWith(name)) && words.slice(k).every((w) => names.where.some((o) => o.startsWith(stem(w))))) return 5;
  }
  return null;
}

/** Everything that fits, the best first. Equal ones stay in the order of the list. */
export function matching<T extends { names: Names }>(list: T[], text: string): { found: T; rank: number }[] {
  const typed = typedAs(text);
  if (typed.spelled.length < 2) return [];
  return list.map((found) => ({ found, rank: rank(found.names, typed) }))
    .filter((f): f is { found: T; rank: number } => f.rank !== null)
    .sort((a, b) => a.rank - b.rank);
}

// The same keys on a Greek and on an English keyboard
const ENGLISH_KEYS = "ertyuiopasdfghjklzxcvbnmw", GREEK_KEYS = "ερτυθιοπασδφγηξκλζχψωβνμς";
const swapped = (text: string) => [...text].map((c) => {
  const en = ENGLISH_KEYS.indexOf(c), el = GREEK_KEYS.indexOf(c);
  return en >= 0 ? GREEK_KEYS[en] : el >= 0 ? ENGLISH_KEYS[el] : c;
}).join("");

/** Other ways to read the same keys, for when the text itself finds nothing */
export function otherReadings(text: string): string[] {
  const small = normalize(text);
  return [swapped(small), small.replace(/(?<!o)u/g, "ou")].filter((t) => t !== small);
}

/** The last try: the beginning of a name with one wrong letter. Never for short words, which differ by one letter anyway. */
export function almost<T extends { names: Names }>(list: T[], text: string): T[] {
  const { sound: heard } = typedAs(text);
  if (heard.length < 5) return [];
  return list.filter(({ names }) => names.sounds.some((n) => n[0] === heard[0]
    && [-1, 0, 1].some((d) => wrongLetters(n.slice(0, heard.length + d), heard) <= 1)));
}
