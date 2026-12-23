// =============================================================
// lib/slug.ts
// =============================================================
// Turns a name into the last part of a web address:
// "Κομμωτήριο Αθηνά" becomes "kommotirio-athina".
// Greek letters are written in Latin ones, because an address with
// Greek letters turns into %CE%BA%CE%BF… when it is shared.
// =============================================================

const PAIRS: Record<string, string> = {
  "ου": "ou", "αυ": "av", "ευ": "ev", "μπ": "b", "ντ": "nt", "γγ": "ng", "γκ": "gk", "τσ": "ts", "τζ": "tz",
};
const LETTERS: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m",
  ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};

export function slugify(text: string): string {
  return text
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // accents
    .toLowerCase()
    .replace(/ου|αυ|ευ|μπ|ντ|γγ|γκ|τσ|τζ/g, (pair) => PAIRS[pair])
    .replace(/[α-ω]/g, (letter) => LETTERS[letter] ?? "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
