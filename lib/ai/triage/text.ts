// =============================================================
// lib/ai/triage/text.ts
// =============================================================
// Makes the different spellings of one Greek word equal, so that
// "ρεύμα", "ΡΕΥΜΑ", "ρευμα" and "reuma" are found by the same rule.
//
// key() writes a text the way it sounds, in Latin letters. It is only
// for comparing: nobody ever sees it.
// =============================================================

import { normalize } from "@/lib/location";

// Longer groups come first: "ου" must be read before "ο" and "υ"
const GREEK: [RegExp, string][] = [
  [/ου/g, "u"], [/αι/g, "e"], [/ει|οι|υι/g, "i"],
  [/α[υ]/g, "av"], [/ε[υ]/g, "ev"],
  [/μπ/g, "b"], [/ντ/g, "d"], [/γκ|γγ/g, "g"], [/τζ/g, "tz"],
  [/α/g, "a"], [/β/g, "v"], [/γ/g, "g"], [/δ/g, "d"], [/ε/g, "e"], [/ζ/g, "z"],
  [/[ηιυ]/g, "i"], [/θ/g, "th"], [/κ/g, "k"], [/λ/g, "l"], [/μ/g, "m"], [/ν/g, "n"],
  [/ξ/g, "ks"], [/[οω]/g, "o"], [/π/g, "p"], [/ρ/g, "r"], [/[σς]/g, "s"], [/τ/g, "t"],
  [/φ/g, "f"], [/χ/g, "x"], [/ψ/g, "ps"],
];

// People write greeklish by sound ("vrisi") or by shape ("brysh"). Both lead to one form.
const LATIN: [RegExp, string][] = [
  [/ou/g, "u"], [/ai/g, "e"], [/ei|oi/g, "i"], [/au/g, "av"], [/eu/g, "ev"],
  [/mp/g, "b"], [/nt/g, "d"], [/gk|gg/g, "g"],
  [/th|8/g, "th"], [/ph/g, "f"], [/ch/g, "x"], [/3/g, "ks"], [/c/g, "k"], [/w/g, "o"], [/y/g, "i"],
  // h is "η" between consonants or at the end (brysh) and "χ" before a vowel (halase)
  [/(?<![t])h(?=[aeiou])/g, "x"], [/(?<![t])h/g, "i"],
];

function soundOf(word: string): string {
  const latin = LATIN.reduce((w, [from, to]) => w.replace(from, to), word);
  const both  = GREEK.reduce((w, [from, to]) => w.replace(from, to), latin);
  // "ρεύμα" is written revma or refma, "βρύση" vrysi or brysi: f, b and v count as one letter
  return both.replace(/[fb]/g, "v").replace(/(.)\1+/g, "$1"); // and double letters as one
}

/** The words of a text by their sound, with a space around each: " trexi nero " */
export function key(text: string): string {
  const words = normalize(text).split(/[^a-zα-ω0-9]+/).filter(Boolean).map(soundOf);
  return ` ${words.join(" ")} `;
}

/**
 * Does the text have a word that starts with this one? A phrase is found when each of its words is.
 * Up to three letters must be the whole word, or "cat" would find κάτω.
 */
export function mentions(textKey: string, phrase: string): boolean {
  return key(phrase).trim().split(" ").every((word) => textKey.includes(word.length > 3 ? ` ${word}` : ` ${word} `));
}
