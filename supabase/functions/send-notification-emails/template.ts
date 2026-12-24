// =============================================================
// supabase/functions/send-notification-emails/template.ts
// =============================================================
// How every email of Trustia looks. One frame for all: picture with
// the logo, headline, a box with the facts, one button, small print.
//
// A NEW KIND OF EMAIL needs an entry in KINDS, or in PLAIN if the words
// of the notification are enough, and a picture in public/email/
// (1200 x 440, JPEG). The frame stays as it is.
//
// WHY IT IS WRITTEN LIKE 1999
//   Email programs drop most of CSS: no variables, no flex, no SVG or
//   WebP. So: tables, inline styles, colours written out, JPEG.
//   Gmail recolours emails in dark mode and cannot be told not to.
//   The logo is therefore part of the picture, on a background of its
//   own, where no recolouring can make it disappear.
//
//   Gmail threw our <style> block away (seen in a real email), so one set
//   of sizes serves phone and desktop, and <style> holds only the dark
//   colours for programs that respect them, such as Apple Mail.
//
// No imports, so that it also runs outside Supabase, for previews.
// =============================================================

export interface Notification {
  title: string;
  body:  string;
  link:  string | null;
  /** What happened. Missing or unknown: the plain look, with title and body as they are */
  kind?:    string | null;
  /** The facts. With them the email writes its own text, in the reader's language */
  details?: Details | null;
  /** Path of the page that stops these emails, for people without an account */
  stop?:    string;
}
export interface Details {
  /** The other person: the customer for a professional, the professional for a customer */
  person?:  string | null;
  /** 2026-12-28 */
  date?:    string | null;
  /** 10:00, only for bookings with a time */
  time?:    string | null;
  /** The professional arrives within so many minutes after `time` (migration 132) */
  arrival?: number | null;
  service?: string | null;
  /** The reader is the professional: the link to the settings is another one */
  toProfessional?: boolean;
  /** 2027-06-23: last day of the free months, for the welcome of a professional */
  freeUntil?: string | null;
  /** How the booking stands now, which may be later than the news itself */
  status?:      string;
  /** Another time is proposed and waits for an answer */
  proposal?:    boolean;
  /** Was it ever a booked appointment, or only a request? */
  wasAccepted?: boolean;
  /** The moment the request closes by itself */
  answerBy?:    string | null;
  /** Why somebody said no: a code of booking_action() (migration 031) */
  reason?:      string | null;
}
type Say = (greek: string, english: string) => string;

interface Kind {
  /** File name in public/email/ */
  picture: string;
  title:   (say: Say, person: string, details?: Details | null) => string;
  /** One sentence on what happens next */
  next?:   (say: Say, details?: Details | null) => string;
  button:  (say: Say) => string;
  /** Only for emails about the account, not about a booking: how to begin */
  start?:  Start;
  /** The reader asked for this one email. No setting switches it off, because no other follows */
  asked?:  boolean;
  /** The body is a ready reply of the other person (migration 116): shown as their words */
  quote?:  boolean;
}
interface Start {
  /** title, what it gives you, page of the site */
  steps: (say: Say) => [string, string, string][];
  /** Last line, with a link */
  also?: (say: Say) => [string, string, string];
}

const KINDS: Record<string, Kind> = {
  // To the professional
  requested: {
    picture: "request",
    title:   (say) => say("Έχεις νέα αίτηση για ραντεβού", "You have a new booking request"),
    next:    (say) => say("Απάντησε όσο πιο γρήγορα μπορείς, γιατί ο πελάτης περιμένει.", "Answer as soon as you can, the customer is waiting."),
    button:  (say) => say("Απάντησε στην αίτηση", "Answer the request"),
  },
  cancelled_by_customer: {
    picture: "cancelled",
    // A request that nobody had accepted was never an appointment
    title:   (say, _, d) => d?.wasAccepted === false
      ? say("Ο πελάτης πήρε πίσω το αίτημα", "The customer took back the request")
      : say("Ο πελάτης ακύρωσε το ραντεβού", "The customer cancelled the appointment"),
    button:  (say) => say("Δες τις κρατήσεις σου", "See your bookings"),
  },
  answer_reminder: {
    picture: "request",
    title:   (say, person) => person ? say(`Περιμένει ακόμα απάντηση: ${person}`, `Still waiting for your answer: ${person}`) : say("Σε περιμένουν ακόμα", "They are still waiting for you"),
    next:    (say) => say("Ένα «δεν μπορώ» βοηθάει κι αυτό. Αν δεν απαντήσεις, το αίτημα κλείνει μόνο του.", "Even a \"no\" helps. Without an answer the request closes by itself."),
    button:  (say) => say("Απάντησε τώρα", "Answer now"),
  },
  expired_unanswered: {
    picture: "cancelled",
    title:   (say) => say("Το αίτημα έκλεισε χωρίς απάντηση", "The request closed without an answer"),
    next:    (say) => say("Προτείναμε στον πελάτη άλλους κοντά του. Η ώρα είναι πάλι ελεύθερη.", "We suggested others nearby to the customer. The time slot is free again."),
    button:  (say) => say("Δες το αίτημα", "See the request"),
  },
  // To the customer
  confirmed: {
    picture: "confirmed",
    title:   (say) => say("Το ραντεβού σου επιβεβαιώθηκε", "Your appointment is confirmed"),
    next:    (say) => say("Αν αλλάξει κάτι, μπορείς να ακυρώσεις από τις κρατήσεις σου.", "If something changes, you can cancel from your bookings."),
    button:  (say) => say("Δες το ραντεβού", "See the appointment"),
  },
  declined: {
    picture: "declined",
    quote:   true,
    title:   (say, person) => person
      ? say(`Αυτή τη φορά δεν γίνεται: ${person}`, `${person} can't take it on this time`)
      : say("Αυτή τη φορά δεν γίνεται", "Not possible this time"),
    next:    (say) => say("Δες ποιος άλλος μπορεί να σε βοηθήσει στην περιοχή σου.", "See who else can help you nearby."),
    button:  (say) => say("Δες άλλους επαγγελματίες", "See other professionals"),
  },
  completed: {
    picture: "review",
    title:   (say) => say("Πώς πήγε η συνεργασία;", "How did it go?"),
    next:    (say) => say("Γράψε μια κριτική. Έτσι ξεχωρίζουν όσοι το αξίζουν.", "Write a review. It helps good professionals stand out."),
    button:  (say) => say("Γράψε κριτική", "Write a review"),
  },
  cancelled_by_professional: {
    picture: "cancelled",
    title:   (say) => say("Το ραντεβού σου ακυρώθηκε", "Your appointment was cancelled"),
    next:    (say) => say("Λυπόμαστε. Δες ποιος άλλος μπορεί, και στείλε του το ίδιο αίτημα.", "Sorry about that. See who else can help and send them the same request."),
    button:  (say) => say("Δες άλλους επαγγελματίες", "See other professionals"),
  },
  no_answer_yet: {
    picture: "request",
    title:   (say) => say("Δεν ήρθε ακόμα απάντηση", "No answer yet"),
    next:    (say) => say("Μπορείς να περιμένεις, ή να στείλεις το ίδιο αίτημα και σε κάποιον άλλον.", "You can wait, or send the same request to someone else too."),
    button:  (say) => say("Δες τι μπορείς να κάνεις", "See what you can do"),
  },
  expired: {
    picture: "declined",
    title:   (say) => say("Δεν ήρθε απάντηση", "There was no answer"),
    next:    (say) => say("Κλείσαμε το αίτημα για να μην περιμένεις άλλο. Δες ποιος άλλος μπορεί κοντά σου.", "We closed the request so that you do not wait any longer. See who else can help nearby."),
    button:  (say) => say("Στείλε το σε άλλον", "Send it to someone else"),
  },
  review_reminder: {
    picture: "review",
    title:   (say, person) => person ? say(`Δύο λεπτά για μια κριτική; ${person}`, `Two minutes for a review? ${person}`) : say("Δύο λεπτά για μια κριτική;", "Two minutes for a review?"),
    next:    (say) => say("Καλή ή κακή, βοηθάει τον επόμενο να διαλέξει. Δεν θα σε ξαναρωτήσουμε.", "Good or bad, it helps the next person choose. We will not ask again."),
    button:  (say) => say("Γράψε κριτική", "Write a review"),
  },
  // To either side
  day_before: {
    picture: "confirmed",
    title:   (say) => say("Αύριο έχεις ραντεβού", "You have an appointment tomorrow"),
    next:    (say) => say("Αν άλλαξε κάτι, πες το τώρα, για να μην περιμένει κανείς άδικα.", "If something changed, say so now, so that nobody waits for nothing."),
    button:  (say) => say("Δες το ραντεβού", "See the appointment"),
  },
  did_it_happen: {
    picture: "review",
    // An invitation, not an inquiry: Trustia is not the middleman
    title:   (say, _, d) => d?.toProfessional ? say("Ζήτα την κριτική σου", "Ask for your review") : say("Πώς πήγε η δουλειά;", "How did the job go?"),
    next:    (say, d) => d?.toProfessional
      ? say("Αν έγινε η δουλειά, δείξε στον πελάτη το QR ή στείλε του τον σύνδεσμο.", "If the job was done, show the customer the QR or send them the link.")
      : say("Αν έγινε, μπορείς να γράψεις κριτική. Έτσι ξεχωρίζουν όσοι το αξίζουν.", "If it was done, you can write a review. It helps good professionals stand out."),
    button:  (say) => say("Άνοιξε το ραντεβού", "Open the appointment"),
  },
  said_not_happened: {
    picture: "cancelled",
    title:   (say, _, d) => d?.toProfessional ? say("Ο πελάτης λέει ότι η δουλειά δεν έγινε", "The customer says the job was not done") : say("Ο επαγγελματίας λέει ότι η δουλειά δεν έγινε", "The professional says the job was not done"),
    next:    (say, d) => d?.toProfessional
      ? say("Αν έγινε, μπορείς να το σημειώσεις στο ραντεβού.", "If it was done, you can note it on the appointment.")
      : say("Αν έγινε, μπορείς να γράψεις κριτική.", "If it was done, you can write a review."),
    button:  (say) => say("Δες το ραντεβού", "See the appointment"),
  },
  // To a visitor who left an address after a search without results (migration 071)
  professional_found: {
    picture: "general",
    title:   (say) => say("Βρέθηκε ο ειδικός που έψαχνες", "The expert you were looking for is here"),
    next:    (say) => say("Γράφτηκε στο Trustia επαγγελματίας που ταιριάζει σε αυτό που έψαξες. Δες το προφίλ και κρίνε εσύ.", "A professional who matches your search has joined Trustia. See the profile and be the judge."),
    button:  (say) => say("Δες ποιος είναι", "See who it is"),
    asked:   true,
  },
  // Once, when the account is new (migration 043). No offers in here: those need a yes
  welcome: {
    picture: "welcome",
    title:   (say) => say("Καλώς ήρθες στο Trustia!", "Welcome to Trustia!"),
    next:    (say) => say("Σ’ ευχαριστούμε που έφτιαξες λογαριασμό. Έτσι ξεκινάς:", "Thank you for joining us. This is how you begin:"),
    button:  (say) => say("Βρες ειδικό", "Find an expert"),
    start: {
      steps: (say) => [
        [say("Βρες τον σωστό ειδικό", "Find the right expert"), say("Διάλεξε τι χρειάζεσαι και πού. Βλέπεις κριτικές, τιμές και απόσταση.", "Choose what you need and where. You see reviews, prices and distance."), "/services"],
        [say("Στείλε αίτημα ή πάρε τηλέφωνο", "Send a request or call"), say("Στις κρατήσεις σου βλέπεις κάθε στιγμή αν σου απάντησαν.", "Your bookings show at any time whether they answered."), "/my-bookings"],
        [say("Κρίνε τον εσύ", "You be the judge"), say("Μετά τη δουλειά γράψε δυο λόγια. Έτσι ξεχωρίζουν όσοι το αξίζουν.", "After the job, write a few words. It helps good professionals stand out."), "/reviews-policy"],
      ],
      also: (say) => [say("Είσαι επαγγελματίας;", "Are you a professional?"), say("Φτιάξε το προφίλ σου", "Create your profile"), "/register/professional"],
    },
  },
  welcome_professional: {
    picture: "welcome-pro",
    title:   (say) => say("Καλώς ήρθες! Το προφίλ σου είναι έτοιμο", "Welcome! Your profile is ready"),
    next:    (say) => say("Σ’ ευχαριστούμε που μας εμπιστεύεσαι τη δουλειά σου. Τρία πράγματα βοηθούν να σε διαλέξουν:", "Thank you for trusting us with your work. Three things help customers choose you:"),
    button:  (say) => say("Άνοιξε τον πίνακά σου", "Open your dashboard"),
    start: {
      steps: (say) => [
        [say("Βάλε φωτογραφίες της δουλειάς σου", "Add photos of your work"), say("Ένα «πριν και μετά» δείχνει περισσότερα από κάθε περιγραφή.", "A \"before and after\" says more than any description."), "/dashboard?tab=profile"],
        [say("Διάλεξε τις περιοχές σου", "Choose your areas"), say("Εμφανίζεσαι εκεί που πραγματικά πηγαίνεις.", "You appear in the places you actually go to."), "/dashboard?tab=areas"],
        [say("Ζήτησε την πρώτη κριτική", "Ask for your first review"), say("Στείλε έναν προσωπικό σύνδεσμο σε πελάτη που είχες ήδη.", "Send a personal link to a customer you already had."), "/dashboard?tab=reviews"],
      ],
    },
  },
};

/**
 * Kinds whose words come from the notification itself, because it says more than
 * the facts of the booking do: which other time was proposed, why a review went
 * down. The database writes them in the reader's language. Here only the look.
 */
const PLAIN: Record<string, { picture: string; button: (say: Say) => string; /** Not about an appointment */ other?: boolean;
  /** The end, the payment or the price of their own subscription: sent also with the emails switched off. Never for an offer */ always?: true }> = {
  // Another time (migration 041)
  time_asked:       { picture: "request",   button: (say) => say("Απάντησε στο αίτημα", "Answer the request") },
  time_proposed:    { picture: "request",   button: (say) => say("Απάντησε στην πρόταση", "Answer the proposal") },
  time_reminder:    { picture: "request",   button: (say) => say("Απάντησε τώρα", "Answer now") },
  time_accepted:    { picture: "confirmed", button: (say) => say("Δες το ραντεβού", "See the appointment") },
  time_refused:     { picture: "general",   button: (say) => say("Δες το ραντεβού", "See the appointment") },
  time_unanswered:  { picture: "general",   button: (say) => say("Δες το ραντεβού", "See the appointment") },
  time_closed:      { picture: "cancelled", button: (say) => say("Δες το αίτημα", "See the request") },
  // Migration 131
  disagreement:        { picture: "general",   button: (say) => say("Δες το ραντεβού", "See the appointment") },
  jobs_cancelled:      { picture: "cancelled", button: (say) => say("Δες τις κρατήσεις σου", "See your bookings") },
  // Migrations 155 to 158
  cancelled_by_trustia: { picture: "cancelled", button: (say) => say("Δες άλλους επαγγελματίες", "See other professionals") },
  requests_paused:    { picture: "general",   button: (say) => say("Πες μας τη δική σου πλευρά", "Tell us your side"), other: true },
  requests_open:      { picture: "confirmed", button: (say) => say("Δες τον πίνακά σου", "See your dashboard"), other: true },
  look_needed:        { picture: "general",   button: (say) => say("Δες το και αποφάσισε", "Look and decide"), other: true },
  profile_stopped:    { picture: "general",   button: (say) => say("Δες το και απάντησε", "See it and answer"), other: true },
  profile_waits:      { picture: "general",   button: (say) => say("Συμπλήρωσε το προφίλ σου", "Complete your profile"), other: true },
  profile_visible:    { picture: "confirmed", button: (say) => say("Δες τον πίνακά σου", "See your dashboard"), other: true },
  objection_answered: { picture: "general",   button: (say) => say("Δες την απάντηση", "See the answer"), other: true },
  details_decided:    { picture: "general",   button: (say) => say("Δες το προφίλ σου", "See your profile"), other: true },
  profile_hidden:     { picture: "general",   button: (say) => say("Δες το και αποφάσισε", "Look and decide"), other: true },
  report_answered:    { picture: "general",   button: (say) => say("Γράψε μας", "Write to us"), other: true },
  // The subscription (migrations 125, 126)
  deal_given:       { picture: "confirmed", button: (say) => say("Δες τη συνδρομή σου", "See your subscription"), other: true, always: true },
  deal_stopped:     { picture: "general",   button: (say) => say("Δες τη συνδρομή σου", "See your subscription"), other: true, always: true },
  price_paused:     { picture: "general",   button: (say) => say("Δες τη συνδρομή σου", "See your subscription"), other: true, always: true },
  price_kept:       { picture: "confirmed", button: (say) => say("Δες τη συνδρομή σου", "See your subscription"), other: true, always: true },
  price_let_go:     { picture: "general",   button: (say) => say("Δες τη συνδρομή σου", "See your subscription"), other: true, always: true },
  period_ends:      { picture: "general",   button: (say) => say("Διάλεξε πλάνο", "Choose a plan"), other: true, always: true },
  period_ended:     { picture: "general",   button: (say) => say("Διάλεξε πλάνο", "Choose a plan"), other: true, always: true },
  deal_decision:    { picture: "general",   button: (say) => say("Δες το και αποφάσισε", "Look and decide"), other: true }, // to staff
  service_reminder: { picture: "general",   button: (say) => say("Κλείσε ραντεβού", "Book an appointment"), other: true },
  // Reviews; review_down and review_back come with migration 105
  // To staff (migration 151)
  danger_report:    { picture: "general",   button: (say) => say("Δες την αναφορά", "See the report"), other: true },
  new_review:       { picture: "review",    button: (say) => say("Δες την κριτική", "See the review"), other: true },
  // Once, some days after looking at a phone number (migration 140). No question in it
  phone_review:     { picture: "review",    button: (say) => say("Γράψε κριτική", "Write a review"), other: true },
  review_reply:     { picture: "review",    button: (say) => say("Δες την απάντηση", "See the reply"), other: true },
  review_down:      { picture: "general",   button: (say) => say("Δες το προφίλ", "See the profile"), other: true },
  review_back:      { picture: "review",    button: (say) => say("Δες την κριτική", "See the review"), other: true },
};

/** Does this kind leave although the person switched off the emails about bookings and reviews? */
export function ignoresSwitch(kind: string | null): boolean {
  return kind === "danger_report" // to staff (151)
    || (!!kind && Object.hasOwn(PLAIN, kind) && !!PLAIN[kind].always);
}

/**
 * Is the news still true? An email that could not leave is tried again for
 * hours, and "you have a new request" must not come after the cancellation.
 * What says how something ended (a no, a cancellation) stays true.
 */
export function stillTrue(kind: string | null, d: Details | null): boolean {
  if (!kind || !d?.status) return true; // not about a booking, or not readable: send it
  switch (kind) {
    case "requested": case "answer_reminder": case "no_answer_yet": case "time_asked":
      return d.status === "pending" && !d.proposal;
    case "time_proposed": case "time_reminder":
      return ["pending", "confirmed"].includes(d.status) && !!d.proposal;
    case "confirmed": case "day_before": case "did_it_happen": case "time_accepted": case "time_refused": case "time_unanswered":
      return d.status === "confirmed";
    case "completed": case "review_reminder":
      return d.status === "completed";
    default:
      return true;
  }
}

/** The reasons as lib/bookings.ts writes them: either side can read them */
const REASONS: Record<string, [string, string]> = {
  busy:                ["Δεν υπάρχει χρόνος τότε", "Not free at that time"],
  far:                 ["Η περιοχή είναι μακριά", "The area is too far"],
  other_work:          ["Δεν κάνει αυτή τη δουλειά", "Does not do this kind of work"],
  urgent:              ["Κάτι έτυχε", "Something came up"],
  found_other:         ["Βρέθηκε κάποιος άλλος", "Someone else was found"],
  changed_mind:        ["Δεν χρειάζεται πια", "No longer needed"],
  customer_absent:     ["Ο πελάτης δεν ήταν εκεί", "The customer was not there"],
  professional_absent: ["Ο επαγγελματίας δεν ήρθε", "The professional did not come"],
  postponed:           ["Αναβλήθηκε", "It was postponed"],
};
/** Emails that say until when to answer, and emails that say why ("declined" says it in its own sentence) */
const WITH_DEADLINE = ["requested", "answer_reminder"];
const WITH_REASON   = ["cancelled_by_customer", "cancelled_by_professional", "said_not_happened"];

/** Text from people (names, notes) must never become HTML */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** "16:00", or "16:00 με 18:00" (as arrivalEnd() of lib/bookings.ts: never past midnight) */
function hours(d: Details, say: Say): string {
  const start = d.time?.slice(0, 5) ?? "";
  if (!start || !d.arrival) return start;
  const [h, m] = start.split(":").map(Number);
  const end = Math.min(h * 60 + m + d.arrival, 23 * 60 + 59);
  return `${start} ${say("με", "to")} ${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** The lines of the box. A fact that is missing leaves no empty line */
function facts(d: Details, say: Say, en: boolean, kind: string): { label: string; value: string }[] {
  const day = d.date ? new Date(`${d.date.slice(0, 10)}T00:00:00Z`) : null;
  const sameYear = day?.getUTCFullYear() === new Date().getFullYear();
  const when = day && !Number.isNaN(day.getTime())
    ? day.toLocaleDateString(en ? "en-GB" : "el-GR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC", ...(sameYear ? {} : { year: "numeric" }) })
    : "";
  const by = d.answerBy && WITH_DEADLINE.includes(kind) ? new Date(d.answerBy) : null;
  const zone = { timeZone: "Europe/Athens" } as const;
  const why = d.reason && WITH_REASON.includes(kind) && Object.hasOwn(REASONS, d.reason) ? REASONS[d.reason] : null;
  const free = d.freeUntil ? new Date(`${d.freeUntil.slice(0, 10)}T00:00:00Z`) : null;
  return [
    { label: say("Δωρεάν", "Free"), value: free && !Number.isNaN(free.getTime())
      ? say("έως ", "until ") + free.toLocaleDateString(en ? "en-GB" : "el-GR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "" },
    { label: say("Με", "With"),          value: d.person ?? "" },
    { label: say("Υπηρεσία", "Service"), value: d.service ?? "" },
    { label: say("Ημέρα", "Day"),        value: when },
    { label: d.arrival ? say("Άφιξη", "Arrival") : say("Ώρα", "Time"), value: hours(d, say) },
    { label: say("Απάντηση", "Answer"), value: by && !Number.isNaN(by.getTime())
      ? `${say("έως ", "by ")}${by.toLocaleDateString(en ? "en-GB" : "el-GR", { weekday: "long", day: "numeric", month: "long", ...zone })}, ${by.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...zone })}` : "" },
    { label: say("Λόγος", "Reason"), value: why ? say(...why) : "" },
  ].filter((f) => f.value);
}

export function notificationEmail(row: Notification, en: boolean, { site, demo: isDemo }: {
  /** Address of the site, without a slash at the end */
  site: string;
  /** Adds the note that Trustia is a demo */
  demo: boolean;
}): { subject: string; text: string; html: string } {
  const say: Say = (greek, english) => (en ? english : greek);
  const all   = row.details ? facts(row.details, say, en, row.kind ?? "") : [];
  // Without facts to show, the texts of the notification itself are used
  const known = row.kind && Object.hasOwn(KINDS, row.kind) ? KINDS[row.kind] : null;
  const kind  = all.length || known?.start ? known : null;
  const plain = !kind && row.kind && Object.hasOwn(PLAIN, row.kind) ? PLAIN[row.kind] : null;
  const start = kind?.start;
  const title = kind?.title(say, row.details?.person ?? "", row.details) ?? row.title;
  // A name that the headline already says is not repeated in the box
  const box   = all.filter((f) => !title.includes(f.value));
  const next  = kind?.next?.(say, row.details) ?? "";
  const open  = (kind ?? plain)?.button(say) ?? say("Δες το στο Trustia", "See it on Trustia");

  // Only links inside the site
  const path     = row.link?.startsWith("/") && !row.link.startsWith("//") ? row.link : "/my-bookings";
  const base     = `${site}${en ? "/en" : ""}`;
  const url      = `${base}${path}`;
  const settings = `${base}${row.details?.toProfessional || path.startsWith("/dashboard") ? "/dashboard?tab=bookings" : "/my-bookings"}#booking-emails`;

  const demo = !isDemo ? ""
    : start ? say("Το Trustia είναι ακόμα σε demo. Οι κρατήσεις δεν είναι πραγματικές και δεν χρεώνεται τίποτα.", "Trustia is still a demo. Bookings are not real and nothing is charged.")
    : plain?.other || kind?.asked ? say("Το Trustia είναι ακόμα σε demo.", "Trustia is still a demo.")
    : say("Το Trustia είναι ακόμα σε demo. Το ραντεβού δεν είναι πραγματικό.", "Trustia is still a demo. This is not a real appointment.");
  const why  = kind?.asked ? say("Το λαμβάνεις επειδή ζήτησες να σε ειδοποιήσουμε. Δεν θα σου ξαναγράψουμε για αυτή την αναζήτηση.", "You get this because you asked us to let you know. We will not write again about this search.")
    : start ? say("Το λαμβάνεις μία φορά, επειδή άνοιξες λογαριασμό στο Trustia.", "You get this once, because you opened an account at Trustia.")
    : plain?.always ? say("Το λαμβάνεις επειδή αφορά τη συνδρομή σου στο Trustia.", "You get this because it is about your Trustia subscription.")
    : say("Το λαμβάνεις επειδή έχεις ανοιχτά τα email για τις κρατήσεις και τις κριτικές σου.", "You get this because emails about your bookings and reviews are on.");
  // Somebody without an account has no settings: one page that stops these emails
  const stop = kind?.asked && row.stop ? `${base}${row.stop}` : "";
  // No link to a switch that does not stop this email
  const noLink = (kind?.asked && !stop) || plain?.always;
  const off  = stop ? say("Δεν το ζήτησες, ή δεν θέλεις άλλα; Σταμάτησέ τα.", "You did not ask, or want no more? Stop them.") : start ? say("Ρυθμίσεις email", "Email settings") : say("Αλλαγή ρύθμισης", "Change this setting");
  const motto = say("Βρες τον σωστό ειδικό. Κρίνε τον εσύ.", "Find the right expert. You be the judge.");

  const p = (text: string, style: string) => `<p style="margin:0 0 20px;${style}">${escapeHtml(text)}</p>`;
  const details = kind && box.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box" bgcolor="#EBF7F7" style="margin:0 0 20px;background:#EBF7F7;border-radius:12px"><tr><td style="padding:8px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${box.map((f) => `
<tr><td width="80" valign="top" class="soft" style="padding:8px 12px 8px 0;font-size:15px;line-height:22px;color:#4B5563">${escapeHtml(f.label)}</td><td valign="top" class="ink" style="padding:8px 0;font-size:16px;line-height:22px;font-weight:bold;color:#1F2937;word-break:break-word">${escapeHtml(f.value)}</td></tr>`).join("")}
</table></td></tr></table>`
    : kind ? "" : p(row.body, "font-size:16px;line-height:25px");
  const words = kind?.quote ? row.body.trim() : "";
  const steps = start?.steps(say) ?? [];
  const also  = start?.also?.(say);
  const guide = steps.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px">${steps.map(([name, text, page], i) => `
<tr><td width="44" valign="top" style="padding:0 0 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="30" height="30" align="center" valign="middle" class="box ink" bgcolor="#EBF7F7" style="background:#EBF7F7;border-radius:15px;font-size:15px;line-height:30px;font-weight:bold;color:#0C5252">${i + 1}</td></tr></table></td><td valign="top" style="padding:2px 0 16px"><a href="${escapeHtml(base + page)}" class="link" style="font-size:16px;line-height:24px;font-weight:bold;color:#1A6E6E">${escapeHtml(name)}</a><br><span class="soft" style="font-size:15px;line-height:23px;color:#4B5563">${escapeHtml(text)}</span></td></tr>`).join("")}
</table>`
    : "";

  return {
    subject: title,
    text: [title, ...(kind ? [box.map((f) => `${f.label}: ${f.value}`).join("\n"), words] : [row.body]), next,
      steps.map(([name, text, page], i) => `${i + 1}. ${name}\n${text}\n${base}${page}`).join("\n\n"),
      `${open}: ${url}`, also ? `${also[0]} ${also[1]}: ${base}${also[2]}` : "", demo, noLink ? why : `${why} ${off}${stop ? "" : ":"} ${stop || settings}`]
      .filter(Boolean).join("\n\n"),
    html: `<!doctype html>
<html lang="${en ? "en" : "el"}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
@media (prefers-color-scheme:dark){.page{background:#10201F!important}.card{background:#182B2A!important}.ink{color:#F3F7F7!important}.soft{color:#B4C5C4!important}.box{background:#21403E!important}.note{background:#40361D!important;color:#F6E7C1!important}.link{color:#7FD0CE!important}.line{border-color:#2C4543!important}}
</style></head>
<body class="page" style="margin:0;padding:0;background:#F1F5F5">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(start ? next : kind ? box.map((f) => f.value).join(", ") || next : row.body)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" bgcolor="#F1F5F5" style="background:#F1F5F5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" bgcolor="#FFFFFF" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td><a href="${escapeHtml(base || site)}" style="text-decoration:none"><img src="${site}/email/${(kind ?? plain)?.picture ?? "general"}.jpg" width="560" alt="trustia.gr" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;background:#EBF7F7;font-size:24px;line-height:72px;font-weight:bold;text-align:center;color:#0C5252"></a></td></tr>
<tr><td style="padding:26px 22px 6px">
<h1 class="ink" style="margin:0 0 20px;font-size:23px;line-height:30px;font-weight:bold;letter-spacing:-0.3px;color:#0C5252;word-break:break-word">${escapeHtml(title)}</h1>
<div class="ink" style="color:#1F2937">${words ? p(`«${words}»`, "font-size:17px;line-height:26px;font-style:italic") : ""}${start ? "" : details}${next ? p(next, "font-size:16px;line-height:25px") : ""}</div>
${guide}${start ? details : ""}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px"><tr><td bgcolor="#1A6E6E" style="background:#1A6E6E;border-radius:10px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 26px;font-size:16px;line-height:20px;font-weight:bold;color:#FFFFFF;text-decoration:none">${escapeHtml(open)}</a></td></tr></table>
${also ? `<p class="soft" style="margin:0 0 24px;font-size:15px;line-height:23px;color:#4B5563">${escapeHtml(also[0])} <a href="${escapeHtml(base + also[2])}" class="link" style="color:#1A6E6E">${escapeHtml(also[1])}</a></p>` : ""}
${demo ? `<p class="note" style="margin:0 0 24px;padding:12px 16px;background:#FDF6E3;border-radius:10px;font-size:14px;line-height:21px;color:#5C4513">${escapeHtml(demo)}</p>` : ""}
</td></tr>
<tr><td style="padding:0 22px 24px"><div class="line soft" style="border-top:1px solid #E5E7EB;padding-top:18px;font-size:13px;line-height:20px;color:#5B6472">
<b>${escapeHtml(motto)}</b><br>${escapeHtml(why)}${noLink ? "" : ` <a href="${escapeHtml(stop || settings)}" class="link" style="color:#1A6E6E">${escapeHtml(off)}</a>`}</div></td></tr>
</table></td></tr></table></body></html>`,
  };
}
