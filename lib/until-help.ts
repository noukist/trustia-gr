// =============================================================
// lib/until-help.ts
// =============================================================
// "Μέχρι να έρθει": what to do in the first minutes, for the trades
// people call in a hurry. Fixed texts, three each. No model words them.
//
// RULES FOR A CHANGE
//   • Every step says where it comes from. No source, no step.
//   • Nothing that needs a tool or opens a device.
//   • Stathi reads a new or changed text before it goes live.
// Sources read on 2026-12-23. No expert has checked the texts.
// =============================================================

type Text = [el: string, en: string];
export interface Step { title: Text; text: Text; sources: Source[] }
interface Source { name: string; url: string }

const THAMES:    Source = { name: "Thames Water", url: "https://www.thameswater.co.uk/help/water-and-waste-help/frozen-or-burst-pipes" };
const WATERSAFE: Source = { name: "WaterSafe", url: "https://www.watersafe.org.uk/advice/general_plumbing_advice/winter_advice/what_should_i_do_if_a_pipe_bursts" };
const CDC:       Source = { name: "CDC", url: "https://www.cdc.gov/disasters/electrical.html" };
const FIRE:      Source = { name: "North Wales Fire and Rescue", url: "https://www.northwalesfire.gov.wales/keeping-you-safe/at-home/looking-after-the-electrics/" };
const RCD:       Source = { name: "Rochdale Boroughwide Housing", url: "https://www.rbh.org.uk/your-home/home-safety/electrical-safety-checks/reset-your-rcd/" };
const DATCP:     Source = { name: "Wisconsin Consumer Protection", url: "https://datcp.wi.gov/Pages/Publications/HiringALocksmith470.aspx" };
const WHICH:     Source = { name: "Which?", url: "https://www.which.co.uk/news/article/locksmith-bait-and-switch-traps-am8jv4B1NF1L" };
const ENAON:     Source = { name: "Enaon EDA", url: "https://ena-on.com/wp-content/uploads/2026/02/Enaon-EDA-IOP-036-Annex-03-%CE%95%CE%9D%CE%97%CE%9C%CE%95%CE%A1%CE%A9%CE%A4%CE%99%CE%9A%CE%9F-%CE%94%CE%95%CE%9B%CE%A4%CE%99%CE%9F-%CE%91%CE%A3%CE%A6%CE%91%CE%9B%CE%9F%CE%A5%CE%A3-%CE%A7%CE%A1%CE%97%CE%A3%CE%97%CE%A3-%CE%A6%CE%A5%CE%A3%CE%99%CE%9A%CE%9F%CE%A5-%CE%91%CE%95%CE%A1%CE%99%CE%9FY.pdf" };
const NHS:       Source = { name: "NHS", url: "https://www.nhs.uk/conditions/carbon-monoxide-poisoning/" };
const GWW:       Source = { name: "Greater Western Water", url: "https://www.gww.com.au/faults-works/helpful-advice/fixing-blocked-sewer" };
const SEATTLE:   Source = { name: "Seattle Public Utilities", url: "https://www.seattle.gov/documents/Departments/SPU/Services/DrainageSewer/sewagecleanupbrochure.pdf" };
const CIPHE:     Source = { name: "CIPHE", url: "https://www.ciphe.org.uk/globalassets/media/pdfs/ciphe-press-advice-sheets---blocked-toilets.pdf" };

/** By category id (lib/constants.ts). A category without a line here shows nothing. */
export const UNTIL_HELP: Record<string, [Step, Step, Step]> = {
  plumber: [
    { title: ["Κλείσε το νερό", "Turn off the water"], sources: [THAMES, WATERSAFE],
      text: ["Γύρισε τον γενικό διακόπτη δεξιά μέχρι τέρμα. Συνήθως είναι κάτω από τον νεροχύτη ή στον μετρητή.",
             "Turn the main tap clockwise until it stops. It is usually under the kitchen sink or at the meter."] },
    { title: ["Νερά κοντά σε πρίζες; Κλείσε το ρεύμα", "Water near sockets? Turn off the power"], sources: [THAMES, CDC],
      text: ["Από τον γενικό του πίνακα, μόνο αν φτάνεις εκεί χωρίς να πατήσεις σε νερά.",
             "Use the main switch of the fuse box, only if you can reach it without standing in water."] },
    { title: ["Άδειασε τους σωλήνες", "Empty the pipes"], sources: [THAMES, WATERSAFE],
      text: ["Σβήσε τη θέρμανση και άνοιξε τις βρύσες, για να φύγει όσο νερό έμεινε. Μάζεψε τα νερά με πετσέτες.",
             "Turn off the heating and open the taps to let out what is left. Soak up the water with towels."] },
  ],
  electrician: [
    { title: ["Μην αγγίζεις ό,τι καίει, σπιθίζει ή βράχηκε", "Do not touch anything hot, sparking or wet"], sources: [FIRE, CDC],
      text: ["Κλείσε το ρεύμα από τον πίνακα, αν φτάνεις με ασφάλεια. Ποτέ νερό σε φωτιά από ρεύμα: βγες έξω και κάλεσε το 199.",
             "Turn off the power at the fuse box if you can reach it safely. Never put water on an electrical fire: get out and call 199."] },
    { title: ["Έπεσε το ρελέ;", "Has the safety switch tripped?"], sources: [RCD],
      text: ["Αν τίποτα δεν μυρίζει καμένο και δεν έχει νερά, βγάλε όλες τις συσκευές από τις πρίζες, σήκωσέ το και βάλε τες μία μία. Αυτή που το ρίχνει μένει εκτός. Αν πέφτει και χωρίς συσκευές, άφησέ το κάτω.",
             "If nothing smells burnt and nothing is wet, unplug every device, switch it back on and plug them in one by one. Leave out the one that trips it. If it trips with nothing plugged in, leave it off."] },
    { title: ["Χτύπησε κάποιον ρεύμα; Μην τον αγγίξεις", "Somebody got a shock? Do not touch them"], sources: [CDC],
      text: ["Μπορεί να ακουμπάει ακόμα το ρεύμα. Κλείσε το ρεύμα αν γίνεται και κάλεσε το 112.",
             "They may still be in contact with it. Turn off the power if you can and call 112."] },
  ],
  locksmith: [
    { title: ["Ζήτα όλη την τιμή από το τηλέφωνο", "Ask for the full price on the phone"], sources: [DATCP, WHICH],
      text: ["Μετάβαση, εργασία και υλικά μαζί, πριν ξεκινήσει να έρθει.",
             "Call-out, work and parts together, before they set off."] },
    { title: ["Ρώτα αν ανοίγει χωρίς τρύπημα", "Ask if it opens without drilling"], sources: [DATCP, WHICH],
      text: ["Το τρύπημα είναι η τελευταία λύση, όταν η κλειδαριά έχει χαλάσει ή έσπασε μέσα το κλειδί.",
             "Drilling is the last resort, when the lock is broken or the key has snapped inside."] },
    { title: ["Πριν πιάσει την πόρτα, ρώτα ξανά", "Before they touch the door, ask again"], sources: [DATCP],
      text: ["Ζήτα να δεις ταυτότητα και ρώτα αν ισχύει η τιμή. Αν άλλαξε, μπορείς να πεις όχι.",
             "Ask to see identification and whether the price still holds. If it has changed, you can say no."] },
  ],
  heating: [
    { title: ["Μυρίζει αέριο; Βγείτε έξω", "Smell of gas? Get out"], sources: [ENAON],
      text: ["Μην ανάψεις φλόγα και μην αγγίξεις διακόπτες ή πρίζες. Άνοιξε τα παράθυρα και κλείσε την κεντρική βάνα αν τη φτάνεις. Από έξω, κάλεσε το 199 ή την Enaon, 800 11 87878.",
             "No flames, and do not touch switches or sockets. Open the windows and close the main gas valve if it is within reach. From outside, call 199 or Enaon, 800 11 87878."] },
    { title: ["Πονοκέφαλος, ζάλη ή ναυτία;", "Headache, dizziness or nausea?"], sources: [NHS],
      text: ["Με λέβητα, σόμπα ή τζάκι αναμμένο, μπορεί να είναι μονοξείδιο του άνθρακα, που δεν μυρίζει. Βγείτε όλοι στον αέρα, κάλεσε το 112 και μην ξαναμπείτε.",
             "With a boiler, stove or fireplace on, it may be carbon monoxide, which has no smell. Get everybody into the open air, call 112 and do not go back in."] },
    { title: ["Σβήσε τον λέβητα και μην τον ανοίξεις", "Turn the boiler off and do not open it"], sources: [NHS, ENAON],
      text: ["Μη φράζεις τα ανοίγματα αερισμού. Τη βλάβη τη φτιάχνει μόνο τεχνικός με άδεια.",
             "Do not cover the air vents. Only a licensed technician may repair it."] },
  ],
  drainage: [
    { title: ["Σταμάτα το νερό στις αποχετεύσεις", "Send no more water down the drains"], sources: [GWW, SEATTLE],
      text: ["Μην τραβάς το καζανάκι και μη βάζεις πλυντήριο ρούχων ή πιάτων.",
             "Do not flush, and do not run the washing machine or the dishwasher."] },
    { title: ["Μην αγγίζεις τα λύματα", "Do not touch the sewage"], sources: [GWW, SEATTLE],
      text: ["Κράτα μακριά παιδιά και ζώα και πλύνε καλά τα χέρια σου. Αν τα νερά φτάνουν σε πρίζες, μη μπαίνεις στον χώρο.",
             "Keep children and pets away and wash your hands well. If the water reaches sockets, stay out of the room."] },
    { title: ["Προσοχή με τα αποφρακτικά", "Careful with drain cleaner"], sources: [CIPHE],
      text: ["Είναι πολύ δυνατά και οι ατμοί τους επικίνδυνοι. Αν δεν είσαι σίγουρος, μη ρίξεις τίποτα.",
             "It is very strong and its fumes can be dangerous. If you are not sure, do not use any."] },
  ],
};
