// =============================================================
// lib/ai/triage/advice.ts
// =============================================================
// What the site says when a request describes a danger. Fixed
// texts: no model words safety advice while somebody waits.
// Not yet checked by an expert; read them before opening the feature.
//   199 Fire Service, 112 European emergency number
// =============================================================

import type { Danger } from "@/lib/ai/triage/types";

export const ADVICE: Record<Danger, { el: string; en: string }> = {
  gas: {
    el: "Μυρίζει αέριο; Μην ανάψεις και μη σβήσεις φώτα ή συσκευές. Άνοιξε τα παράθυρα, βγείτε όλοι έξω και από εκεί κάλεσε το 199 ή το 112.",
    en: "Smell of gas? Do not switch lights or devices on or off. Open the windows, get everybody out and call 199 or 112 from outside.",
  },
  fire: {
    el: "Φωτιά; Βγείτε όλοι έξω, χωρίς ασανσέρ, και κάλεσε αμέσως το 199 ή το 112.",
    en: "Fire? Get everybody out, without using the lift, and call 199 or 112 at once.",
  },
  electric: {
    el: "Μην αγγίζεις την πρίζα, τον πίνακα ή τη συσκευή. Αν βγαίνει καπνός ή φωτιά, βγείτε έξω και κάλεσε το 199 ή το 112. Αν χτυπήθηκε κάποιος από ρεύμα, κάλεσε το 112.",
    en: "Do not touch the socket, the fuse box or the device. If there is smoke or fire, get out and call 199 or 112. If somebody got an electric shock, call 112.",
  },
  lift: {
    el: "Μείνετε μέσα και πατήστε το κουμπί κινδύνου. Μην προσπαθήσετε να ανοίξετε την πόρτα. Για απεγκλωβισμό κάλεσε το 199 ή το 112.",
    en: "Stay inside and press the alarm button. Do not try to open the door. To be freed, call 199 or 112.",
  },
  general: {
    el: "Αν κινδυνεύει κάποιος αυτή τη στιγμή, απομακρυνθείτε και κάλεσε το 112.",
    en: "If somebody is in danger right now, move away and call 112.",
  },
};
