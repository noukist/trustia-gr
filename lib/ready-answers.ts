// =============================================================
// lib/ready-answers.ts
// =============================================================
// Five answers for a day with many complaints. Staff picks one, reads it
// and changes what does not fit. Nothing leaves by itself.
//
// They promise only what the site does: we show people and what others
// write about them, we do not judge who is right.
// =============================================================

export interface ReadyAnswer { id: string; label: string; el: string; en: string }

export const READY_ANSWERS: ReadyAnswer[] = [
  {
    id: "bad-review", label: "Θέλει να σβήσουμε μια κακή κριτική",
    el: "Καλησπέρα,\n\nκαταλαβαίνουμε ότι μια κακή κριτική πονάει. Δεν ήμασταν εκεί και δεν μπορούμε να κρίνουμε ποιος έχει δίκιο, γι' αυτό δεν σβήνουμε κριτικές επειδή ο ένας διαφωνεί.\n\nΜπορείς να απαντήσεις δημόσια κάτω από την κριτική. Όποιος τη διαβάζει θα δει και τη δική σου πλευρά.\n\nΑν έχει βρισιές ή προσωπικά στοιχεία, ή αν έχεις στοιχείο ότι είναι ψεύτικη, πάτα «Αναφορά» κάτω από την κριτική και γράψε μας τι ξέρεις.\n\nTrustia",
    en: "Hello,\n\nwe understand that a bad review hurts. We were not there and cannot judge who is right, so we do not delete reviews because one side disagrees.\n\nYou can answer in public, under the review. Whoever reads it will see your side too.\n\nIf it contains insults or personal details, or if you have something that shows it is fake, press “Report” under the review and tell us what you know.\n\nTrustia",
  },
  {
    id: "bad-job", label: "Η δουλειά δεν έγινε καλά, ή δεν έγινε",
    el: "Καλησπέρα,\n\nλυπόμαστε που δεν πήγε καλά. Το Trustia δείχνει επαγγελματίες, δεν κάνει τη δουλειά και δεν παίρνει μέρος στη συμφωνία σας. Γι' αυτό δεν μπορούμε να επιστρέψουμε χρήματα ή να πούμε ποιος έχει δίκιο.\n\nΜίλα πρώτα με τον επαγγελματία. Ό,τι κι αν γίνει, γράψε κριτική: έτσι το μαθαίνει ο επόμενος.\n\nΑν κινδύνεψε κάποιος, γράψε μας τώρα τι έγινε, για να το δούμε αμέσως.\n\nTrustia",
    en: "Hello,\n\nwe are sorry it did not go well. Trustia shows professionals. We do not do the job and we are not part of your agreement, so we cannot return money or say who is right.\n\nTalk to the professional first. Whatever happens, write a review: that is how the next person finds out.\n\nIf anybody was in danger, tell us now what happened, so that we look at it at once.\n\nTrustia",
  },
  {
    id: "not-paid", label: "Ο πελάτης δεν πλήρωσε ή δεν ήταν εκεί",
    el: "Καλησπέρα,\n\nλυπόμαστε για τον χαμένο κόπο. Η πληρωμή είναι ανάμεσα σε σένα και τον πελάτη, και εμείς δεν μπορούμε να τη ζητήσουμε για σένα.\n\nΜπορείς όμως να μη δέχεσαι άλλα αιτήματά του: άνοιξε το ραντεβού από τις κρατήσεις σου και πάτα «Μη δέχομαι άλλα αιτήματα από αυτόν τον πελάτη».\n\nTrustia",
    en: "Hello,\n\nwe are sorry for the wasted effort. Payment is between you and the customer, and we cannot ask for it on your behalf.\n\nYou can stop their requests, though: open the appointment in your bookings and press “No more requests from this customer”.\n\nTrustia",
  },
  {
    id: "my-details", label: "Κάποιος χρησιμοποιεί το όνομα ή το τηλέφωνό του",
    el: "Καλησπέρα,\n\nευχαριστούμε που μας το είπες. Στείλε μας τον σύνδεσμο του προφίλ και πες μας ποιο στοιχείο είναι δικό σου. Μη στείλεις φωτογραφία ταυτότητας.\n\nΘα το δει άνθρωπος. Αν το στοιχείο είναι δικό σου, το προφίλ κρύβεται.\n\nTrustia",
    en: "Hello,\n\nthank you for telling us. Send us the link of the profile and tell us which detail is yours. Please do not send a photo of your identity card.\n\nA person will look at it. If the detail is yours, the profile will be hidden.\n\nTrustia",
  },
  {
    id: "hidden-profile", label: "Ρωτά γιατί δεν φαίνεται το προφίλ του",
    el: "Καλησπέρα,\n\nη αιτία είναι γραμμένη στον πίνακά σου, στο πάνω μέρος της σελίδας. Εκεί μπορείς να μας πεις και τη δική σου πλευρά, μία φορά. Τη διαβάζει άνθρωπος και σου απαντά.\n\nTrustia",
    en: "Hello,\n\nthe reason is written in your dashboard, at the top of the page. There you can also tell us your side, once. A person reads it and answers.\n\nTrustia",
  },
];

/** The language they wrote in: any Greek letter means Greek */
export const answerFor = (answer: ReadyAnswer, theirText: string): string =>
  /[Ͱ-Ͽἀ-῿]/.test(theirText) || !/[a-z]/i.test(theirText) ? answer.el : answer.en;
