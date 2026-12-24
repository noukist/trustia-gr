// =============================================================
// lib/help/iphone-guide.ts: Trustia's icon on an iPhone, press by press
// =============================================================
// Shown where notifications are switched on (components/push/PushSwitch)
// and in the help article "iphone-icon". Change the words here, once.
//
// Every button is written in BOTH languages: the language of the phone is
// often not that of the site. Names as in Apple's guide, order as seen on
// a real iPhone in English (24 December 2026).
//
// PICTURES: public/guides/iphone/, drawn by tools/iphone-guide-pictures.mjs.
// For a real screenshot, put the file there and change `picture`.
// =============================================================

import type { Text } from "./articles";

export interface PictureStep {
  picture: string;
  /** What the picture shows, for whoever cannot see it */
  alt:     Text;
  press:   Text;
  /** If it looks different on their phone */
  more?:   Text;
}

export const IPHONE_ICON: PictureStep[] = [
  {
    picture: "/guides/iphone/1.svg",
    alt:   ["Η μπάρα του Safari, με σημάδι στο κουμπί με τις τρεις γραμμές", "The Safari bar, with the button with three lines marked"],
    press: ["Άνοιξε το Trustia στο Safari και πάτα τις τρεις γραμμές στην μπάρα του Safari, αριστερά από τη διεύθυνση.", "Open Trustia in Safari and tap the three lines in the Safari bar, to the left of the address."],
    more:  ["Όχι το μενού του Trustia, που μοιάζει και είναι πάνω στη σελίδα. Η μπάρα δεν είναι ίδια σε κάθε iPhone: μπορεί να είναι κάτω ή πάνω στην οθόνη, ή να έχει τρεις τελείες. Αν βλέπεις ένα τετράγωνο με βελάκι προς τα πάνω, πάτα αυτό και πήγαινε στο 3.", "Not the menu of Trustia, which looks similar and is at the top of the page. The bar is not the same on every iPhone: it may be at the bottom or the top, or have three dots. If you see a square with an arrow pointing up, tap that and go to 3."],
  },
  {
    picture: "/guides/iphone/2.svg",
    alt:   ["Το μενού του Safari, με σημάδι στην Κοινή χρήση", "The Safari menu, with Share marked"],
    press: ["Πάτα «Κοινή χρήση» (Share).", "Tap “Share” (Κοινή χρήση)."],
  },
  {
    picture: "/guides/iphone/3.svg",
    alt:   ["Το κάτω μέρος μιας μεγάλης λίστας, με σημάδι στην Προσθήκη στην οθόνη Αφετηρίας", "The bottom of a long list, with Add to Home Screen marked"],
    press: ["Κύλησε τη λίστα μέχρι κάτω και πάτα «Προσθήκη στην οθόνη Αφετηρίας» (Add to Home Screen).", "Scroll to the bottom of the list and tap “Add to Home Screen” (Προσθήκη στην οθόνη Αφετηρίας)."],
    more:  ["Η λίστα είναι μεγάλη και αυτό είναι από τα τελευταία. Τα «Add Bookmark» και «Add to Favorites» μοιάζουν, αλλά δεν κάνουν την ίδια δουλειά. Αν δεν υπάρχει, πάτα «Επεξεργασία ενεργειών» (Edit Actions) στο τέλος της λίστας και πρόσθεσέ το.", "The list is long and this is one of the last. “Add Bookmark” and “Add to Favorites” look similar but do something else. If it is not there, tap “Edit Actions” (Επεξεργασία ενεργειών) at the end of the list and add it."],
  },
  {
    picture: "/guides/iphone/4.svg",
    alt:   ["Η οθόνη με το εικονίδιο του Trustia, με σημάδι στο κουμπί Προσθήκη", "The screen with the Trustia icon, with the Add button marked"],
    press: ["Άφησε ανοιχτό το «Άνοιγμα ως εφαρμογής Ιστού» (Open as Web App) και πάτα «Προσθήκη» (Add).", "Leave “Open as Web App” (Άνοιγμα ως εφαρμογής Ιστού) on and tap “Add” (Προσθήκη)."],
    more:  ["Σε παλιότερα iPhone δεν υπάρχει αυτός ο διακόπτης. Πάτα απλώς «Προσθήκη».", "Older iPhones do not have this switch. Just tap “Add”."],
  },
  {
    picture: "/guides/iphone/5.svg",
    alt:   ["Η οθόνη Αφετηρίας, με σημάδι στο εικονίδιο του Trustia", "The Home Screen, with the Trustia icon marked"],
    press: ["Άνοιξε το Trustia από το νέο εικονίδιο, συνδέσου και πάτα «Ναι, ειδοποίησέ με».", "Open Trustia from the new icon, sign in and press “Yes, notify me”."],
    more:  ["Τη σύνδεση τη ζητάει ξανά, ακόμα κι αν είσαι ήδη μέσα στο Safari. Είναι φυσιολογικό και γίνεται μία φορά. Μετά το iPhone ρωτάει αν επιτρέπεις ειδοποιήσεις: πες ναι.", "It asks you to sign in again, even if you already did so in Safari. That is normal and happens once. Then the iPhone asks whether to allow notifications: say yes."],
  },
];

/** After the last step, and in the article: a silent phone is not a fault */
export const SILENT_PHONE: Text = [
  "Αν το κινητό είναι στο αθόρυβο, η ειδοποίηση εμφανίζεται στην οθόνη χωρίς ήχο.",
  "If the phone is on silent, the notification appears on the screen without a sound.",
];
