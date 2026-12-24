// =============================================================
// lib/licences.ts
// =============================================================
// Which categories need a licence or an official certificate before a
// person may offer the work alone, and what the paper is called.
//
// Only trades where the state asks for one are listed; for the rest the
// site asks nothing. Sources (December 2026):
//   plumber, electrician, hvac, heating   ν. 3982/2011 with π.δ. 112/2012,
//                                         108/2013, 1/2013, 114/2012
//   boiler-service the same paper as heating: setting burners and cleaning
//                  boilers is work of the "τεχνικός εγκαταστάσεων καύσης"
//                  (Region of Central Macedonia, Guide 7, 2026)
//   elevators      mitos.gov.gr, "Άδεια Συνεργείου Συντήρησης Ανελκυστήρα"
//   alarms-cctv    mitos.gov.gr, licence of the police, ν. 2518/1997
//   pest-control   mitos.gov.gr, notification for the use of biocides
//   hairdresser, nail-tech                mitos.gov.gr, "Αναγγελία Άσκησης…"
//   architect, civil-engineer             mitos.gov.gr, "Άδεια Εξάσκησης…"
//
// The list is about what we ASK. The answer, and whether an admin has
// checked it, live in the table professional_licences (migration 035).
// =============================================================

export interface LicenceRule {
  /** What the paper is called */
  el: string;
  en: string;
  /** Who gives it, as an example in the form */
  issuerEl: string;
  issuerEn: string;
}

const REGION = { issuerEl: "π.χ. Περιφέρεια, Π.Ε. Καβάλας", issuerEn: "e.g. Region, Kavala regional unit" };

const LICENCES: Record<string, LicenceRule> = {
  "plumber":        { el: "Άδεια αρχιτεχνίτη ή εργοδηγού υδραυλικού", en: "Plumber's licence", ...REGION },
  "electrician":    { el: "Άδεια εγκαταστάτη ηλεκτρολόγου",           en: "Electrical installer's licence", ...REGION },
  "hvac":           { el: "Άδεια ψυκτικού",                           en: "Refrigeration technician's licence", ...REGION },
  "heating":        { el: "Άδεια εγκαταστάτη εγκαταστάσεων καύσης",   en: "Combustion installer's licence", ...REGION },
  "boiler-service": { el: "Άδεια εγκαταστάτη εγκαταστάσεων καύσης",   en: "Combustion installer's licence", ...REGION },
  "elevators":      { el: "Άδεια συνεργείου συντήρησης ανελκυστήρων", en: "Lift maintenance licence", ...REGION },
  "alarms-cctv":    { el: "Άδεια για συστήματα ασφαλείας",            en: "Security systems licence", issuerEl: "π.χ. Ελληνική Αστυνομία", issuerEn: "e.g. Hellenic Police" },
  "pest-control":   { el: "Γνωστοποίηση επιχείρησης απεντομώσεων",    en: "Pest control business notification", issuerEl: "π.χ. ΔΑΟΚ Καβάλας", issuerEn: "e.g. DAOK Kavala" },
  "hairdresser":    { el: "Βεβαίωση άσκησης επαγγέλματος κομμωτή",    en: "Hairdresser's certificate", issuerEl: "π.χ. Δήμος Καβάλας", issuerEn: "e.g. Municipality of Kavala" },
  "nail-tech":      { el: "Βεβαίωση τεχνίτη περιποίησης χεριών και ποδιών", en: "Hand and foot care certificate", issuerEl: "π.χ. Δήμος Καβάλας", issuerEn: "e.g. Municipality of Kavala" },
  "architect":      { el: "Άδεια άσκησης επαγγέλματος αρχιτέκτονα",   en: "Architect's licence", issuerEl: "π.χ. ΤΕΕ", issuerEn: "e.g. Technical Chamber (TEE)" },
  "civil-engineer": { el: "Άδεια άσκησης επαγγέλματος πολιτικού μηχανικού", en: "Civil engineer's licence", issuerEl: "π.χ. ΤΕΕ", issuerEn: "e.g. Technical Chamber (TEE)" },
};

/** The rule of a category, or undefined when we ask for nothing */
export function licenceRule(categoryId: string): LicenceRule | undefined {
  return Object.hasOwn(LICENCES, categoryId) ? LICENCES[categoryId] : undefined;
}

/** Same limits as the database, migration 035 */
export const LICENCE_NUMBER_MAX = 60;
export const LICENCE_ISSUER_MAX = 120;

/** What the public may know, for each trade: a row of public_licences() (161) */
export interface PublicLicence {
  category_id: string;
  status:     "declared" | "verified";
  checked_at: string | null;
}
