// =============================================================
// lib/ai/triage/danger.ts
// =============================================================
// GUARDRAIL: when somebody describes something dangerous, a list of
// professionals is the wrong answer. Fixed rules decide this BEFORE
// any model, because it must work the same way every time, at once,
// and also when the model is off, slow or wrong.
//
// Every rule needs a dangerous thing AND a sign that it is happening,
// so "θέλω σύνδεση φυσικού αερίου" stays an ordinary request.
// =============================================================

import type { Danger } from "@/lib/ai/triage/types";
import { key, mentions } from "@/lib/ai/triage/text";

interface Rule {
  danger:     Danger;
  /** Who helps when the danger is over */
  categoryId: string;
  thing:      string[];
  sign:       string[];
  /** Words that make it an ordinary request again */
  unless?:    string[];
}

const RULES: Rule[] = [
  { danger: "gas", categoryId: "heating",
    thing: ["αέριο", "αερίου", "υγραέριο", "υγραερίου", "γκάζι", "gas", "monoxide", "μονοξείδιο"],
    sign:  ["μυρίζ", "μύρισ", "μυρωδιά", "βρωμ", "διαρροή", "διαρρέ", "smell", "leak", "ζαλίζ", "ζαλάδ", "dizzy"] },
  { danger: "electric", categoryId: "electrician",
    thing: ["πρίζα", "πρίζες", "πίνακας", "πίνακα", "ρεύμα", "καλώδι", "διακόπτη", "ρελέ", "φις", "socket", "outlet", "wire", "wiring", "fuse box", "electric"],
    sign:  ["καπνίζ", "καπνό", "καπνοί", "σπίθ", "σπινθήρ", "καίγετ", "κάηκε", "καμένο", "μυρίζει καμέν", "λιώσ", "λιών", "χτυπάει", "με χτύπησ", "ηλεκτροπληξ", "νερά", "smok", "spark", "burn", "melt", "shock"] },
  { danger: "lift", categoryId: "elevators",
    thing: ["ασανσέρ", "ανελκυστήρ", "elevator", "lift"],
    sign:  ["κλείστηκ", "κλεισμέν", "εγκλωβ", "παγιδευ", "μέσα στο", "stuck", "trapped"] },
  { danger: "fire", categoryId: "fireplaces",
    thing: ["φωτιά", "φλόγες", "πυρκαγιά", "fire", "flames"],
    sign:  ["έπιασε", "πιάσει", "πήρε", "πήραμε", "πήραν", "βοήθεια", "caught", "help"] },
  // "Έχουμε φωτιά" alone is an emergency; in a fireplace it is an ordinary evening
  { danger: "fire", categoryId: "fireplaces",
    thing:  ["φωτιά", "φλόγες", "πυρκαγιά", "καίγεται", "fire", "flames"],
    sign:   ["έχουμε", "βγαίν", "σπίτι", "κουζίνα", "δωμάτιο", "τώρα", "house", "kitchen"],
    unless: ["τζάκι", "σόμπα", "ξυλόσομπα", "ψησταριά", "καυστήρ", "ανάβουμε", "ανάβω", "fireplace", "stove"] },
];

/** The danger a text describes, or null */
export function findDanger(text: string): { danger: Danger; categoryId: string } | null {
  const k = key(text);
  const has = (list: string[]) => list.some((phrase) => mentions(k, phrase));
  const rule = RULES.find((r) => has(r.thing) && has(r.sign) && !has(r.unless ?? []));
  return rule ? { danger: rule.danger, categoryId: rule.categoryId } : null;
}
