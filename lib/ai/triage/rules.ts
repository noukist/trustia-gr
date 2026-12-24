// =============================================================
// lib/ai/triage/rules.ts
// =============================================================
// The free way: look for known words. It has two jobs.
//   1. BASELINE: a model that costs money has to beat this score
//      (npm run check:ai), or there is no reason to pay for it.
//   2. FALLBACK: it answers whenever the model is off, too slow, out of
//      slots or wrong. The customer never waits for a dead end.
//
// Words are beginnings: "βούλωσ" finds βούλωσε and βούλωσαν. Accents,
// capitals and greeklish do not matter (text.ts).
//
// English words count by sound too, so "pool" would find πολύ and "hair"
// χέρι: such words are written longer here.
//
// Categories an admin adds later have no words here. They are still
// found by their name.
// =============================================================

import { MAX_SUGGESTIONS, type TriageCategory } from "@/lib/ai/triage/types";
import { key, mentions } from "@/lib/ai/triage/text";

const WORDS: Record<string, string[]> = {
  "house-cleaning":  ["καθαρισμ σπίτι", "καθάρισμα", "καθαρίστρια", "καθαρίσει", "σφουγγάρισμα", "σκούπισμα", "φασίνα", "clean house", "cleaner"],
  "office-cleaning": ["καθαρισμ γραφεί", "καθάρισμα γραφεί", "καθαρ γραφείο", "καθαρ επιχείρηση", "καθαρ κατάστημα", "καθαρ πολυκατοικία", "clean office"],
  "ironing":         ["σίδερ", "σιδέρωμα", "σιδερώσει", "πουκάμισα", "iron"],
  "gardening":       ["κήπο", "κηπουρ", "κλάδεμα", "κλαδέψ", "γκαζόν", "γρασίδι", "δέντρα", "φυτά", "θάμνο", "πότισμα", "garden", "lawn"],
  "pet-sitting":     ["σκύλο", "σκυλί", "γάτα", "γάτο", "κατοικίδι", "βόλτα σκύλ", "dog", "cat", "pet"],
  "small-moving":    ["μεταφέρ", "μεταφορά", "κουβαλήσ", "μεταφορά πλυντήριο", "μεταφέρ καναπέ", "βανάκι", "carry"],
  "babysitting":     ["μωρό", "νταντά", "παιδί κρατάει", "φύλαξη παιδι", "προσέχει παιδι", "προσέχει κόρη", "προσέχει γιο", "babysit", "nanny"],
  "elderly-care":    ["ηλικιωμέν", "γιαγιά", "παππού", "μητέρα μου", "πατέρα μου", "γηροκόμ", "elderly"],
  "tutoring":        ["μαθήματα", "ιδιαίτερ", "μαθηματικά", "φυσική", "χημεία", "αγγλικά", "λυκείου", "γυμνασίου", "πανελλήνιες", "διαβάζει παιδί", "φροντιστ", "tutor", "lessons"],
  "plumber":         ["υδραυλικ", "βρύση", "βρύσες", "νεροχύτ", "νιπτήρ", "καζανάκι", "σωλήν", "διαρροή", "στάζει", "τρέχει νερό", "θερμοσίφων", "ζεστό νερό", "τουαλέτα", "λεκάνη", "ντους", "πίεση νερ", "plumb", "tap", "leak"],
  "electrician":     ["ηλεκτρολόγ", "ρεύμα", "πρίζα", "πρίζες", "ρελέ", "ασφάλεια πέφτει", "πίνακα", "φωτιστικ", "διακόπτη", "καλώδι", "βραχυκύκλωμα", "φορτιστή αυτοκιν", "φως", "electric", "power", "socket"],
  "painter":         ["βάψιμο", "βάψω", "βάψει", "ελαιοχρωμα", "μπογιά", "μπογιατζή", "χρώμα τοίχ", "μούχλα", "ξεφλουδ", "painter", "painting"],
  "handyman":        ["μάστορα", "μαστορέματα", "μικροεπισκευ", "μερεμέτ", "κρεμάσ", "ράφι", "κάδρο", "τρύπα τοίχ", "handyman"],
  "hvac":            ["κλιματιστικ", "κλιματισμ", "αιρκοντίσιον", "ψυκτικ", "φρέον", "air condition"],
  "locksmith":       ["κλειδ", "κλειδαρ", "κλειδώθηκ", "αφαλό", "λουκέτο", "ξεκλειδ", "lock", "key"],
  "moving":          ["μετακομ", "μετακόμισ", "αλλάζω σπίτι", "moving", "move house"],
  "pest-control":    ["κατσαρίδ", "κοριο", "μυρμήγκ", "ποντίκ", "ποντικ", "απεντόμ", "έντομα", "τερμίτ", "σφήκ", "ψύλλ", "αρουραί", "cockroach", "mice", "bugs"],
  "furniture-assembly": ["συναρμολόγ", "στήσει ντουλάπα", "μοντάρ", "ikea", "έπιπλ", "βιδώσει", "assembl", "furniture"],
  "appliance-repair": ["πλυντήριο", "ψυγείο", "φούρνο", "κουζίνα χάλασε", "στεγνωτήριο", "απορροφητήρ", "συσκευ", "εστία", "washing machine", "fridge", "oven", "dishwasher"],
  "windows-frames":  ["κουφώμα", "κούφωμα", "αλουμίν", "παράθυρ", "μπαλκονόπορτα", "σήτα", "σήτες", "window"],
  "awnings":         ["τέντα", "τέντες", "πέργκολ", "σκίαστρ", "awning"],
  "security-doors":  ["πόρτα ασφαλείας", "θωρακισμένη", "πόρτα εισόδου", "security door"],
  "drainage":        ["αποχέτευσ", "αποχετεύσ", "βούλωσ", "βουλωμέν", "απόφραξ", "ξεβουλώ", "σιφόνι", "φρεάτιο", "βόθρο", "drain", "clogged", "blocked"],
  "drywall":         ["γυψοσανίδ", "ψευδοροφή", "γύψιν", "drywall"],
  "flooring":        ["πάτωμα", "πατώμα", "παρκέ", "λαμινέιτ", "laminate", "δάπεδ", "floor"],
  "tiles-marble":    ["πλακάκι", "πλακάκ", "πλακάς", "μάρμαρ", "tiles", "marble", "πάτωμα", "πατώμα", "δάπεδ", "floor"],
  "plastering":      ["σοβά", "σοβατ", "σοβάδες", "plaster"],
  "carpentry":       ["ξυλουργ", "μαραγκ", "ξύλιν", "επιπλοποι", "ντουλάπια κουζίνας", "wood", "carpent"],
  "railings":        ["κάγκελ", "σίδερα", "σιδερ πόρτα", "μεταλλικ", "συγκόλλησ", "ηλεκτροκόλλησ", "railing", "weld"],
  "heating":         ["καλοριφέρ", "λέβητ", "καυστήρ", "θέρμανση", "σώματα κρύα", "φυσικό αέριο", "φυσικού αερίου", "αντλία θερμότητας", "radiator", "boiler", "heating"],
  "boiler-service":  ["λέβητ", "καυστήρ", "συντήρηση λέβητ", "συντήρηση καυστήρ", "σέρβις λέβητ", "σέρβις καυστήρ", "service λέβητ", "service καυστήρ", "ρύθμιση καυστήρ", "καθαρισμ λέβητ", "boiler", "burner"],
  "wallpaper":       ["ταπετσαρ", "wallpaper"],
  "glass-glazing":   ["τζάμι", "τζαμι", "τζάμια", "καθρέφτ", "υαλοπίνακ", "κρύσταλλο", "glass", "mirror"],
  "alarms-cctv":     ["συναγερμ", "κάμερα", "κάμερες", "θυροτηλεόρασ", "θυροτηλέφων", "alarm", "camera", "cctv"],
  "shutters":        ["ρολό", "ρολά", "ρολού", "ιμάντα", "παντζούρ", "shutter"],
  "nail-tech":       ["νύχια", "μανικιούρ", "πεντικιούρ", "ημιμόνιμο", "nail", "manicure"],
  "makeup-artist":   ["μακιγιάζ", "μακιγιέρ", "βάψιμο νύφης", "makeup", "make up"],
  "hairdresser":     ["μαλλιά", "κούρεμα", "κουρευτ", "κομμωτ", "χτένισμα", "ανταύγειες", "haircut", "hairdress"],
  "lash-brow":       ["βλεφαρίδ", "φρύδι", "φρύδια", "eyelash", "eyebrow"],
  "renovation":      ["ανακαίνισ", "ανακαινίσ", "renovat"],
  "architect":       ["αρχιτέκτ", "αρχιτεκτον", "σχέδια σπιτιού", "architect"],
  "civil-engineer":  ["πολιτικό μηχανικό", "πολιτικός μηχανικός", "μηχανικό", "τακτοποίηση αυθαιρέτ", "αυθαίρετ", "ενεργειακό πιστοποιητικό", "άδεια δόμησης", "τοπογραφικ", "civil engineer"],
  "interior-designer": ["διακοσμ", "διακόσμησ", "interior", "decorat"],
  "solar-panels":    ["φωτοβολταϊκ", "ηλιακά πάνελ", "net metering", "solar"],
  "smart-home":      ["έξυπνο σπίτι", "smart", "από το κινητό", "alexa"],
  "kitchen-bath":    ["νέα κουζίνα", "καινούργια κουζίνα", "νέο μπάνιο", "καινούργιο μπάνιο", "αλλάξω κουζίνα", "αλλάξω μπάνιο", "new kitchen", "new bathroom"],
  "insulation":      ["μόνωσ", "μονώσ", "στεγανοποίησ", "ταράτσα", "υγρασία", "insulat"],
  "structural":      ["κολώνα", "δοκάρι", "μπετό", "μπετά", "θεμέλι", "ρωγμή", "ρωγμές", "χτίσιμο", "γκρεμίσ", "concrete"],
  "fireplaces":      ["τζάκι", "τζάκια", "καμινάδα", "ξυλόσομπα", "fireplace", "chimney"],
  "elevators":       ["ασανσέρ", "ανελκυστήρ", "elevator", "lift"],
  "pools":           ["πισίνα", "πισίνας", "πισίνες", "swimming pool"],
  "fencing":         ["περίφραξ", "φράχτ", "συρματόπλεγμα", "περιφράξ", "fence"],
  "excavation":      ["εκσκαφ", "σκάψ", "σκάψιμο", "μπάζα", "χωματουργ", "οικόπεδο καθαρισμ", "excavat"],
};

/** The services whose words the text has, best first */
export function matchByWords(text: string, categories: TriageCategory[]): string[] {
  const k = key(text);
  return categories
    .map((c) => {
      // A phrase of more words says more than a single word, so it counts more
      const found = (WORDS[c.id] ?? []).filter((phrase) => mentions(k, phrase)).map((phrase) => phrase.split(" ").length);
      // The name itself: "Ψυκτικός / Κλιματισμός" is found by either part
      const byName = [c.nameEl, c.nameEn].some((name) => name.split("/").some((part) => mentions(k, part)));
      return { id: c.id, score: found.reduce((sum, n) => sum + n * n, 0) + (byName ? 1 : 0) };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SUGGESTIONS)
    .map((c) => c.id);
}
