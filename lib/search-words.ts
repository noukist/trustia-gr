// =============================================================
// lib/search-words.ts
// =============================================================
// Finds the service a visitor means, however they type it:
//
//   "ydravlikos", "ΥΔΡΑΥΛΙΚΟΣ", "ιδραυλικός", "υδραυλικοί"  →  plumber
//   "μπογιατζής", "bogiatzis"                               →  painter
//
// Three plain rules, no AI and no request to a server:
//   1. Words are compared by their SOUND, so accents, capitals, greeklish
//      and spelling with the wrong ι/η/υ or ο/ω do not matter.
//   2. WORDS lists what people call each service. An entry is the beginning
//      of a word, so endings (plural, genitive) do not matter either.
//   3. A long word may have one letter wrong, a very long one two. Such a
//      match is a GUESS: it is offered, never applied by itself.
//
// Two services that fit equally well are both returned: the visitor chooses.
//
// Categories the admin adds later have no words here. They are still found
// by their name. The measured lists are in tests/search/.
// =============================================================

import { normalize } from "@/lib/location";

// ── 1. Sound ─────────────────────────────────────────────────

// Longer groups come first: "ου" must be read before "ο" and "υ". Capital U is the sound "ου"
const GREEK: [RegExp, string][] = [
  [/ου/g, "U"], [/αι/g, "e"], [/ει|οι|υι/g, "i"], [/αυ/g, "av"], [/ευ/g, "ev"],
  [/μπ/g, "b"], [/ντ/g, "d"], [/γκ|γγ/g, "g"],
  [/α/g, "a"], [/β/g, "v"], [/γ/g, "g"], [/δ/g, "d"], [/ε/g, "e"], [/ζ/g, "z"], [/[ηιυ]/g, "i"],
  [/θ/g, "th"], [/κ/g, "k"], [/λ/g, "l"], [/μ/g, "m"], [/ν/g, "n"], [/ξ/g, "x"], [/[οω]/g, "o"],
  [/π/g, "p"], [/ρ/g, "r"], [/[σς]/g, "s"], [/τ/g, "t"], [/φ/g, "f"], [/χ/g, "x"], [/ψ/g, "ps"],
];

// Greeklish is written by sound ("ilektrologos") or by shape ("hlektrologos"). Both lead to one form.
// x stands for ξ and for χ in greeklish, so the two count as one sound.
const LATIN: [RegExp, string][] = [
  [/ou|oy/g, "U"], [/ai/g, "e"], [/ei|oi/g, "i"], [/a[uy]/g, "av"], [/e[uy]/g, "ev"],
  [/mp/g, "b"], [/nt/g, "d"], [/gk|gg|ng/g, "g"], [/dh/g, "d"], [/ph/g, "f"], [/8/g, "th"],
  [/ch|kh(?=[aeiou])|ks|3/g, "x"], [/c|q/g, "k"], [/w/g, "o"], [/[yu]/g, "i"],
  // h is "χ" before a vowel (halase) and "η" elsewhere (hlektrologos, brysh)
  [/(?<!t)h(?=[aeio])/g, "x"], [/(?<!t)h/g, "i"],
];

function soundOf(word: string): string {
  const latin = LATIN.reduce((w, [from, to]) => w.replace(from, to), word);
  const both  = GREEK.reduce((w, [from, to]) => w.replace(from, to), latin);
  // "υδραυλικός" is written ydravlikos and ydraflikos, "βάψιμο" vapsimo and bapsimo: b, f, v are one letter
  return both.replace(/[fb]/g, "v").replace(/(.)\1+/g, "$1"); // and double letters are one
}

/** The words of a text, each by its sound. Only for comparing: nobody ever sees it. */
export function soundWords(text: string): string[] {
  return normalize(text).split(/[^a-zα-ω0-9]+/).filter(Boolean).map(soundOf);
}

/** Letters to change, add, leave out or swap to get from one word to the other */
export function wrongLetters(a: string, b: string): number {
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length];
}

// ── 2. What people call each service ─────────────────────────

// "κήπο" finds κήπος and κήπου. "=γάτα" is the whole word only: for short
// words, and for those that begin other words by sound: "βρύσ" would find
// βρίσκω, and "κομμωτ" the town Κομοτηνή.
// An entry of two words needs both, in any order, and says more than one.
const WORDS: Record<string, string[]> = {
  "house-cleaning":  ["καθαρισμ σπιτ", "καθαριότητα", "καθαρίστρια", "καθάρισμα", "φασίνα", "σφουγγάρισμα", "cleaner", "cleaning lady", "house clean", "maid"],
  "office-cleaning": ["καθαρισμ γραφεί", "καθάρισμα γραφεί", "καθαριότητα γραφεί", "καθαρισμ πολυκατοικ", "καθαρισμ καταστ", "office clean"],
  "ironing":         ["σιδέρωμα", "σιδερώ", "ironing"],
  "gardening":       ["κηπουρ", "=κήπος", "=κήπο", "=κήπου", "=κήποι", "κλάδεμα", "κλαδέμα", "γκαζόν", "garden", "gardner", "lawn"],
  "pet-sitting":     ["κατοικίδι", "=σκύλος", "=σκύλο", "=σκύλου", "=γάτα", "=γάτας", "dog walk", "dog sit", "=pet", "pet sit"],
  "small-moving":    ["μικρομεταφορ", "μεταφορά", "μεταφορές", "μεταφορέας", "small moving"],
  "babysitting":     ["νταντά", "μπέιμπι σίτερ", "μπειμπισίτ", "φύλαξη παιδι", "babysit", "baby sit", "nanny", "childcare"],
  "elderly-care":    ["ηλικιωμέν", "γηροκόμ", "φροντίδα γιαγιά", "φροντίδα παππού", "elderly", "caregiver"],
  "tutoring":        ["ιδιαίτερ", "φροντιστήρ", "μαθήματα", "μαθηματικά", "καθηγητ", "δάσκαλ", "tutor", "lessons"],
  "plumber":         ["υδραυλικ", "=βρύση", "=βρύσες", "=βρύσης", "νεροχύτ", "νιπτήρ", "καζανάκι", "θερμοσίφων", "διαρροή", "σωλήν", "plumb"],
  "electrician":     ["ηλεκτρολόγ", "ηλεκτρολογικ", "ελεκτρολόγ", "ηλεκτρικ εγκατάστασ", "=πρίζα", "=πρίζες", "βραχυκύκλωμα", "electrician", "electrical"],
  "painter":         ["ελαιοχρωμα", "μπογιατζ", "βάψιμο", "βαψίματα", "=μπογιά", "painter", "painting"],
  "handyman":        ["=μάστορας", "=μάστορα", "=μάστορες", "=μαστόρια", "μαστορέματα", "μερεμέτ", "μικροεπισκευ", "handyman"],
  "hvac":            ["ψυκτικ", "ψυχτικ", "κλιματισ", "αιρκοντίσιον", "ερκοντίσιον", "φρέον", "air condition", "aircon", "=ac"],
  "locksmith":       ["κλειδαρ", "κλειδωνιά", "κλείδωμα", "κλειδώθηκα", "ξεκλείδωμα", "λουκέτο", "locksmith"],
  "moving":          ["μετακόμισ", "μεταφορικ", "removals", "moving", "movers"],
  "pest-control":    ["απεντόμ", "απολύμανσ", "μυοκτον", "κατσαρίδ", "ποντίκ", "κοριο", "κοριός", "τερμίτ", "μυρμήγκ", "pest", "exterminator", "cockroach"],
  "furniture-assembly": ["συναρμολόγ", "έπιπλ συναρμολόγ", "ikea", "furniture assembl"],
  "appliance-repair": ["επισκευ συσκευ", "ηλεκτρικ συσκευ", "πλυντήρι", "ψυγεί", "=φούρνος", "=φούρνο", "στεγνωτήρι", "appliance", "washing machine", "fridge"],
  "windows-frames":  ["κουφώμα", "αλουμίν", "αλουμινά", "παράθυρ", "μπαλκονόπορτ", "=σήτα", "=σήτες", "window"],
  "awnings":         ["=τέντα", "=τέντες", "τεντάς", "πέργκολ", "awning", "pergola"],
  "security-doors":  ["πόρτ ασφαλεί", "θωρακισμέν", "security door"],
  "drainage":        ["αποχέτευσ", "αποχετεύσ", "απόφραξ", "αποφράξ", "ξεβούλωμα", "βούλωσ", "βουλωμέν", "=βόθρος", "=βόθρο", "drain", "sewage"],
  "drywall":         ["γυψοσανίδ", "γυψάς", "γυψαδ", "ψευδοροφ", "drywall", "plasterboard"],
  "flooring":        ["πάτωμα", "πατωματ", "=παρκέ", "παρκετ", "δάπεδ", "ξύλιν πάτωμ", "ξύλιν δάπεδ", "λαμινέιτ", "laminate", "floor", "parquet"],
  "tiles-marble":    ["πλακάκ", "πλακάς", "πλακάδ", "μάρμαρ", "μαρμαρά", "πάτωμα", "πατωματ", "δάπεδ", "πλακάκ πάτωμ", "πλακάκ δάπεδ", "μάρμαρ πάτωμ", "μάρμαρ δάπεδ", "μαρμάριν δάπεδ", "tiler", "tiles", "marble", "floor"],
  "plastering":      ["σοβατ", "=σοβάς", "=σοβάδες", "plasterer", "plastering"],
  "carpentry":       ["ξυλουργ", "μαραγκ", "επιπλοποι", "carpent"],
  "railings":        ["κάγκελ", "σιδερ κατασκευ", "σιδεράς", "σιδερά", "μεταλλουργ", "ηλεκτροκόλλησ", "ηλεκτροσυγκόλλησ", "συγκόλλησ", "railing", "welder", "welding"],
  "heating":         ["καλοριφέρ", "λέβητ", "καυστήρ", "θέρμανσ", "θερμάνσ", "φυσικ αέρι", "αντλία θερμότητας", "heating", "boiler", "radiator"],
  // "λέβητας" alone may be a new one or a service, so both are offered
  "boiler-service":  ["λέβητ", "καυστήρ", "καυστηρατζ", "συντήρησ λέβητ", "συντήρησ καυστήρ", "συντηρητ λέβητ", "συντηρητ καυστήρ", "service λέβητ", "service καυστήρ", "σέρβις λέβητ", "σέρβις καυστήρ", "ρύθμισ καυστήρ", "ρύθμισ λέβητ", "καθαρισμ λέβητ", "καθαρισμ καυστήρ", "συντήρησ καλοριφέρ", "service καλοριφέρ", "σέρβις καλοριφέρ", "boiler", "burner", "boiler service"],
  "wallpaper":       ["ταπετσαρ", "wallpaper"],
  "glass-glazing":   ["τζάμι", "τζαμάς", "τζαμτζ", "υαλοπίνακ", "καθρέφτ", "glazier", "glazing"],
  "alarms-cctv":     ["συναγερμ", "=κάμερα", "=κάμερες", "θυροτηλεόρασ", "θυροτηλέφων", "=alarm", "=alarms", "cctv"],
  "shutters":        ["=ρολό", "=ρολά", "ρολάς", "παντζούρ", "shutter"],
  "nail-tech":       ["=νύχια", "=νυχιών", "νυχού", "μανικιούρ", "πεντικιούρ", "ονυχοπλαστικ", "=nail", "=nails", "manicur", "pedicur"],
  "makeup-artist":   ["μακιγι", "makeup", "make up"],
  "hairdresser":     ["=κομμωτής", "=κομμωτή", "=κομμωτές", "κομμωτήρ", "κομμώτρ", "κούρεμα", "κουρέας", "κουρεί", "κουρείς", "χτένισμα", "=μαλλιά", "μπαρμπέρ", "hairdress", "haircut", "barber"],
  "lash-brow":       ["βλεφαρίδ", "=φρύδια", "=φρύδι", "φρυδιών", "eyelash", "eyebrow", "=lashes", "=brows"],
  "renovation":      ["ανακαίνισ", "ανακαινίσ", "renovat"],
  "architect":       ["αρχιτέκτ", "αρχιτεκτον", "architect"],
  "civil-engineer":  ["πολιτικ μηχανικ", "αυθαίρετ", "τοπογράφ", "civil engineer"],
  "interior-designer": ["διακοσμητ", "διακόσμησ", "interior design", "decorator"],
  "solar-panels":    ["φωτοβολταϊκ", "ηλιακ πάνελ", "solar"],
  "smart-home":      ["έξυπν σπίτι", "smart home"],
  "kitchen-bath":    ["ανακαίνισ κουζίν", "ανακαίνισ μπάνι", "=κουζίνα", "=κουζίνες", "=μπάνιο", "=μπάνια", "kitchen", "bathroom"],
  "insulation":      ["μόνωσ", "μονώσ", "θερμομόνωσ", "υγρομόνωσ", "στεγανοποίησ", "insulat", "waterproofing"],
  "structural":      ["δομικ εργασί", "οικοδόμ", "πλινθ", "=χτίστης", "=μπετά", "structural", "builder"],
  "fireplaces":      ["=τζάκι", "=τζάκια", "τζακά", "καμινάδ", "fireplace", "chimney"],
  "elevators":       ["ασανσέρ", "ανελκυστήρ", "elevator", "=lift", "=lifts"],
  "pools":           ["πισίν", "=pool", "=pools", "swimming pool"],
  "fencing":         ["περίφραξ", "περιφράξ", "φράχτ", "φράκτ", "συρματόπλεγμα", "fence", "fencing"],
  "excavation":      ["εκσκαφ", "χωματουργ", "=μπάζα", "excavat"],
};

// ── 3. Matching ──────────────────────────────────────────────

/** An ending may add this many letters: υδραυλικ + ών. More is usually another word */
const ENDING = 6;

type Part = { sound: string; whole: boolean };
const SOUNDS = Object.fromEntries(Object.entries(WORDS).map(([id, phrases]) => [id, phrases.map((phrase) =>
  phrase.split(" ").map((w): Part => ({ whole: w.startsWith("="), sound: soundWords(w)[0] ?? "" })))]));

const isExact = (typed: string, { sound, whole }: Part) =>
  whole ? typed === sound : typed.startsWith(sound) && typed.length - sound.length <= ENDING;

/** A long word with a wrong letter in it. The first letter must be right, or too many words look alike */
function isNear(typed: string, { sound, whole }: Part): boolean {
  if (whole || sound.length < 7 || typed[0] !== sound[0]) return false;
  const allowed = sound.length >= 9 ? 2 : 1;
  // The entry is only a beginning: compare it with beginnings of about its length
  for (let n = sound.length - allowed; n <= sound.length + allowed; n++) {
    if (n <= typed.length && typed.length - n <= ENDING && wrongLetters(typed.slice(0, n), sound) <= allowed) return true;
  }
  return false;
}

/** What the rules need to know about a category (lib/categories.ts) */
interface Named { id: string; nameEl: string; nameEn: string }

/** Names do not change while the page is open, so their sounds are worked out once */
const nameSounds = new Map<string, string[]>();
function soundsOfName(name: string): string[] {
  let sounds = nameSounds.get(name);
  if (!sounds) nameSounds.set(name, (sounds = soundWords(name)));
  return sounds;
}

export interface FoundServices {
  /** Category ids that fit equally well. Empty: nothing fits. */
  ids: string[];
  /** True when one service fits and no letter had to be corrected: it may be applied without asking. */
  sure: boolean;
}

/** The services a text means. Words the rules do not know, such as a town, are ignored. */
export function findServices(text: string, categories: Named[]): FoundServices {
  const typed = soundWords(text);
  if (typed.length === 0) return { ids: [], sure: false };

  const scoreWith = (fits: (typed: string, part: Part) => boolean) => categories.map((c) => {
    // A name counts too, each side of "Ψυκτικός / Κλιματισμός" by itself
    const names = [c.nameEl, c.nameEn].flatMap((n) => n.split("/")).map((n) => soundsOfName(n).map((sound) => ({ sound, whole: sound.length < 5 }))); // "AC" begins too many words
    const found = [...(SOUNDS[c.id] ?? []), ...names]
      .filter((parts) => parts.length > 0 && parts.every((part) => typed.some((t) => fits(t, part))))
      .map((parts) => parts.length);
    return { id: c.id, score: Math.max(0, ...found) }; // an entry of two words says more than one word
  });

  for (const [fits, exact] of [[isExact, true], [isNear, false]] as const) {
    const scores = scoreWith(fits);
    const top = Math.max(0, ...scores.map((s) => s.score));
    if (top === 0) continue; // wrong letters are looked for only when nothing fits as typed
    const ids = scores.filter((s) => s.score === top).map((s) => s.id);
    return { ids, sure: exact && ids.length === 1 };
  }
  return { ids: [], sure: false };
}

/** The same while the visitor is still typing: "ilek" already offers the electrician. Best first. */
export function suggestServices(text: string, categories: Named[]): string[] {
  const query = normalize(text);
  if (!query) return [];
  const { ids } = findServices(text, categories);
  const typed = soundWords(text), last = typed.at(-1) ?? "";
  // "kle" may be on its way to "klei", which sounds different
  const ends = [last, soundWords(`${query}i`).at(-1) ?? ""];
  // One or two letters say too little, so there only the name itself counts
  const begins = (words: string[]) => query.length >= 3 && last.length >= 2 && words.some((w) => ends.some((e) => w.startsWith(e))) &&
    typed.slice(0, -1).every((t) => words.some((w) => w.startsWith(t)));
  const started = categories.filter((c) =>
    normalize(`${c.nameEl} ${c.nameEn}`).includes(query) || begins(soundsOfName(`${c.nameEl} ${c.nameEn}`)) ||
    (SOUNDS[c.id] ?? []).some((parts) => begins(parts.map((p) => p.sound)))).map((c) => c.id);
  return [...new Set([...ids, ...started])];
}
