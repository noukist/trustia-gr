// =============================================================
// lib/help/articles.ts: the answers of /help, in Greek and English
// =============================================================
// One entry = one question people ask. The order is the order of the page.
//
// RULES
//   - Every sentence must be true on the site. If you change how something
//     works, look for it here too.
//   - Numbers that an admin can change are written as {tokens} and come
//     from the database (lib/help/values.ts). Prices are never written:
//     the article links to the price page.
//   - Names of buttons are written as the site shows them, in « ».
//   - `words`: other words people use for the same thing. The search
//     reads them, the page does not show them.
//   - A slug is an address that people have saved. Do not rename it.
// =============================================================

import { IPHONE_ICON, SILENT_PHONE, type PictureStep } from "./iphone-guide";

/** [Greek, English] */
export type Text = readonly [string, string];
export type Block =
  | { p: Text }        // paragraph
  | { h: Text }        // small heading
  | { steps: Text[] }  // numbered
  | { list: Text[] }   // bullets
  | { pictures: PictureStep[] }; // numbered, a picture for each

export type Audience = "customer" | "pro" | "all";

export interface Article {
  slug:    string;
  for:     Audience;
  title:   Text;
  /** The answer in one or two sentences. Also shown in the results */
  short:   Text;
  body:    Block[];
  links?:  { href: string; label: Text }[];
  words:   Text;
}

export const ARTICLES: Article[] = [
  // ── Customers ───────────────────────────────────────────────
  {
    slug: "book",
    for: "customer",
    title: ["Πώς βρίσκω επαγγελματία;", "How do I find a professional?"],
    short: ["Ψάχνεις με υπηρεσία και περιοχή, ανοίγεις ένα προφίλ και παίρνεις τηλέφωνο. Για εσένα είναι δωρεάν.", "Search by service and area, open a profile and call. It is free for you."],
    body: [
      { steps: [
        ["Άνοιξε τις «Υπηρεσίες», διάλεξε τι χρειάζεσαι και γράψε την περιοχή σου.", "Open “Services”, choose what you need and write your area."],
        ["Σύγκρινε τα προφίλ: κριτικές, τιμές, φωτογραφίες από δουλειές.", "Compare the profiles: reviews, prices, photos of past work."],
        ["Στο προφίλ πάτα «Εμφάνιση τηλεφώνου» για να καλέσεις. Χρειάζεται λογαριασμός, δωρεάν. Μέρα, ώρα και τιμή τα λέτε μεταξύ σας.", "On the profile press “Show phone number” to call. You need an account, which is free. The day, the hour and the price are between the two of you."],
      ] },
      { h: ["Μπορώ να κλείσω ραντεβού από το site;", "Can I book on the site?"] },
      { p: ["Μόνο αν το προφίλ έχει κουμπί για ραντεβού. Τότε στέλνεις αίτημα, και γίνεται ραντεβού μόλις ο επαγγελματίας το δεχτεί. Στα άλλα προφίλ παίρνεις τηλέφωνο.", "Only if the profile has a booking button. Then you send a request, and it becomes an appointment once the professional accepts it. On the other profiles you call."] },
      { h: ["Μπορώ να στείλω φωτογραφία του προβλήματος;", "Can I send a photo of the problem?"] },
      { p: ["Μόνο μαζί με αίτημα για ραντεβού: έως 3, στη φόρμα του ή μετά στη σελίδα του. Τις βλέπει μόνο ο επαγγελματίας που διάλεξες. Σβήνονται 30 μέρες μετά το ραντεβού, ή 3 μέρες αν δεν προχωρήσει.", "Only with a request for an appointment: up to 3, in its form or later on its page. Only the professional you chose sees them. They are deleted 30 days after the appointment, or after 3 days if it does not go ahead."] },
      { h: ["Πόσο κοστίζει;", "What does it cost?"] },
      { p: ["Το Trustia δεν παίρνει τίποτα από εσένα, ούτε προμήθεια από τη δουλειά. Πληρώνεις μόνο τον επαγγελματία, απευθείας, όπως συμφωνήσετε.", "Trustia takes nothing from you, and no commission on the job. You only pay the professional, directly, as the two of you agree."] },
    ],
    links: [
      { href: "/services", label: ["Βρες επαγγελματία", "Find a professional"] },
      { href: "/how-it-works", label: ["Πώς λειτουργεί το Trustia", "How Trustia works"] },
    ],
    words: ["ψάχνω αναζήτηση μάστορα τεχνίτη κράτηση κανονίζω πληρώνω χρησιμοποιήσω χρέωση χρεώνει δωρεάν κόστος προμήθεια τηλέφωνο αριθμός καλέσω νούμερο κινητό φωτογραφία βλάβη βλάβης στείλω πρόβλημα", "search booking appointment free cost charge fee commission phone number call contact photo picture of the problem"],
  },
  {
    slug: "nothing-found",
    for: "customer",
    title: ["Δεν βρίσκω κανέναν στην περιοχή μου ή λείπει μια υπηρεσία", "I find nobody in my area, or a service is missing"],
    short: ["Άφησε το email σου στη σελίδα των αποτελεσμάτων και σου γράφουμε όταν έρθει επαγγελματίας. Αν λείπει η υπηρεσία, πες μας ποια.", "Leave your email on the page of the results and we write when a professional joins. If the service is missing, tell us which one."],
    body: [
      { h: ["Δεν υπάρχει κανείς κοντά μου", "There is nobody near me"] },
      { p: ["Όταν μια αναζήτηση δεν βγάζει κανέναν, γράψε το email σου εκεί και πάτα «Ειδοποίηση». Σου στέλνουμε ένα email όταν γραφτεί επαγγελματίας για αυτή την υπηρεσία που εξυπηρετεί το μέρος σου. Δεν χρειάζεται λογαριασμός.", "When a search finds nobody, write your email there and press “Notify me”. We send one email when a professional for that service who covers your place joins. You need no account."] },
      { p: ["Κάθε τέτοιο email έχει σύνδεσμο που τα σταματάει για πάντα. Το αίτημά σου σβήνεται μετά από έναν χρόνο.", "Every such email has a link that stops them for good. Your request is deleted after a year."] },
      { h: ["Δεν υπάρχει η υπηρεσία που θέλω", "The service I want is not there"] },
      { p: ["Στο τέλος της σελίδας «Υπηρεσίες», στο «Ποια υπηρεσία λείπει;», γράψε την με δυο λέξεις. Έτσι ξέρουμε τι να προσθέσουμε. Δεν στέλνουμε απάντηση σε αυτό.", "At the end of the page “Services”, under “Which service is missing?”, write it in a couple of words. This is how we know what to add. We send no answer to it."] },
    ],
    links: [{ href: "/services", label: ["Όλες οι υπηρεσίες", "All services"] }],
    words: ["δεν έχετε υπηρεσία που ψάχνω κανένας κανέναν κοντά δεν υπάρχει κανένα αποτέλεσμα ειδοποίησέ με μόλις βρεθεί πόλη χωριό νησί προσθέστε υπηρεσία", "there is no plumber in my town nobody none near empty no results notify me town village island add service"],
  },
  {
    slug: "no-answer",
    for: "customer",
    title: ["Έστειλα αίτημα και δεν απάντησε κανείς", "I sent a request and nobody answered"],
    short: ["Ο επαγγελματίας έχει έως {answer} ώρες. Αν δεν απαντήσει, το αίτημα κλείνει μόνο του και σου προτείνουμε άλλους.", "The professional has up to {answer} hours. Without an answer the request closes by itself and we suggest others."],
    body: [
      { p: ["Στις «Οι Κρατήσεις μου» κάθε αίτημα γράφει μέχρι πότε περιμένεις απάντηση. Αν το ραντεβού είναι κοντά, ο χρόνος είναι λιγότερος.", "In “My Bookings” every request says until when you wait for an answer. If the appointment is near, the time is shorter."] },
      { h: ["Αν βιάζεσαι", "If you are in a hurry"] },
      { list: [
        ["Άνοιξε το προφίλ και κάλεσε με την «Εμφάνιση τηλεφώνου».", "Open the profile and call with “Show phone number”."],
        ["Όταν περάσει ο μισός χρόνος, η σελίδα του αιτήματος δείχνει κι άλλους της ίδιας κατηγορίας κοντά σου. Σε όσους παίρνουν αιτήματα το στέλνεις με ένα πάτημα.", "Once half of the time has passed, the page of the request shows others of the same category near you. For those who take requests, one press sends it."],
        ["Μπορείς να ακυρώσεις το αίτημα όποτε θέλεις, χωρίς χρέωση.", "You can cancel the request whenever you like, at no charge."],
      ] },
      { p: ["Αν είναι επείγον, για παράδειγμα διαρροή, τηλεφώνησε καλύτερα παρά να στείλεις αίτημα.", "If it is urgent, a leak for example, a phone call is better than a request."] },
    ],
    links: [{ href: "/my-bookings", label: ["Οι Κρατήσεις μου", "My Bookings"] }],
    words: ["δεν απαντάει περιμένω αναμονή καμία απάντηση εκκρεμεί αγνοεί άργησε πότε θα απαντήσει έληξε βρείτε μου άλλον κάποιος άλλος αρνήθηκε απέρριψε δεν μπορεί επείγον", "no reply waiting pending ignored late expired declined refused urgent"],
  },
  {
    slug: "problem-with-the-job",
    for: "customer",
    title: ["Δεν ήρθε ή δεν έκανε καλά τη δουλειά", "They did not come, or the job went wrong"],
    short: ["Μίλησε πρώτα με τον επαγγελματία. Μετά γράψε κριτική ή κάνε αναφορά.", "Talk to the professional first. Then write a review or report the profile."],
    body: [
      { p: ["Αν υπάρχει κίνδυνος, για παράδειγμα μυρωδιά γκαζιού, φωτιά ή κάποιος που σε απειλεί, κάλεσε πρώτα το 112. Εμείς δεν απαντάμε αμέσως.", "If there is danger, such as a smell of gas, fire or somebody threatening you, call 112 first. We do not answer at once."] },
      { h: ["Δεν ήρθε", "They did not come"] },
      { p: ["Άνοιξε το ραντεβού στις «Οι Κρατήσεις μου» και πάτα «Η δουλειά δεν έγινε». Ο επαγγελματίας ειδοποιείται. Αν λέει κάτι διαφορετικό, μιλήστε μεταξύ σας: το Trustia δεν κρίνει ποιος έχει δίκιο.", "Open the appointment in “My Bookings” and press “The job was not done”. The professional is told. If they say something else, please talk to each other: Trustia does not judge who is right."] },
      { h: ["Ήρθε, αλλά η δουλειά δεν είναι σωστή", "They came, but the job is not right"] },
      { steps: [
        ["Κάλεσε τον επαγγελματία και πες του τι δεν πάει καλά. Κράτα φωτογραφίες.", "Call the professional and say what is wrong. Keep photos."],
        ["Πάτα «Γράψε κριτική» στο ραντεβού και γράψε όσα έγιναν. Ο επαγγελματίας δεν μπορεί να τη σβήσει.", "Press “Write a review” on the appointment and write what happened. The professional cannot remove it."],
        ["Αν πιστεύεις ότι πρόκειται για απάτη ή ψεύτικα στοιχεία, πάτα «Αναφορά» στο προφίλ.", "If you think it is a scam or false information, press “Report” on the profile."],
      ] },
      { h: ["Μπορώ να πάρω τα χρήματά μου πίσω από το Trustia;", "Can Trustia give me my money back?"] },
      { p: ["Όχι. Η πληρωμή γίνεται απευθείας στον επαγγελματία και δεν περνάει από εμάς, οπότε δεν έχουμε κάτι να επιστρέψουμε. Το ζητάς από εκείνον.", "No. You pay the professional directly and the money never passes through us, so we have nothing to return. You ask the professional for it."] },
    ],
    links: [{ href: "/my-bookings", label: ["Οι Κρατήσεις μου", "My Bookings"] }],
    words: ["δεν εμφανίστηκε με έστησε παράπονο καταγγελία απάτη εξαπάτησε κορόιδεψε κλέφτης ζημιά χάλασε κακή δουλειά επιστροφή χρημάτων λεφτά αποζημίωση εγγύηση αναφορά", "no show never came complaint scam fraud damage bad work broke refund money back compensation guarantee report"],
  },
  // ── Everybody ───────────────────────────────────────────────
  {
    slug: "change-or-cancel",
    for: "all",
    title: ["Πώς αλλάζω ή ακυρώνω ένα ραντεβού;", "How do I change or cancel an appointment?"],
    short: ["Άνοιξε το ραντεβού και πάτα «Άλλη ώρα» ή «Ακύρωση ραντεβού». Ειδοποιούμε εμείς την άλλη πλευρά.", "Open the appointment and press “Another time” or “Cancel the appointment”. We tell the other side."],
    body: [
      { h: ["Άλλη μέρα ή ώρα", "Another day or time"] },
      { steps: [
        ["Άνοιξε το ραντεβού: ως πελάτης από «Οι Κρατήσεις μου», ως επαγγελματίας από την καρτέλα «Κρατήσεις».", "Open the appointment: as a customer from “My Bookings”, as a professional from the tab “Bookings”."],
        ["Πάτα «Άλλη ώρα» και διάλεξε πότε σε βολεύει.", "Press “Another time” and choose when it suits you."],
        ["Αν το ραντεβού ήταν ήδη κλεισμένο, μένει όπως είναι μέχρι να συμφωνήσει και η άλλη πλευρά.", "If the appointment was already booked, it stays as it is until the other side agrees too."],
      ] },
      { h: ["Ακύρωση", "Cancelling"] },
      { p: ["Πάτα «Ακύρωση» και διάλεξε έναν λόγο. Γίνεται μέχρι την ώρα του ραντεβού και το Trustia δεν χρεώνει τίποτα. Αν είναι για σήμερα, κάλεσε κιόλας: είναι ευγενικό και σίγουρο.", "Press “Cancel” and choose a reason. You can do it until the hour of the appointment, and Trustia charges nothing. If it is for today, call as well: it is kind, and certain."] },
      { p: ["Αν η ώρα έχει περάσει, δεν ακυρώνεται πια. Πες μας αν έγινε ή όχι, στην ίδια σελίδα.", "Once the hour has passed it can no longer be cancelled. Tell us on the same page whether it took place."] },
    ],
    links: [
      { href: "/my-bookings", label: ["Οι Κρατήσεις μου", "My Bookings"] },
      { href: "/dashboard?tab=bookings", label: ["Κρατήσεις επαγγελματία", "Bookings of a professional"] },
    ],
    words: ["ακύρωση μεταφορά αναβολή μετάθεση αλλαγή ώρας ημερομηνία άλλη μέρα αλλάξω κράτηση δεν μπορώ να πάω", "cancel reschedule move postpone different day date time change booking"],
  },
  {
    slug: "reviews",
    for: "all",
    title: ["Πώς γράφω ή αλλάζω μια κριτική;", "How do I write or change a review?"],
    short: ["Από το προφίλ του επαγγελματία, αφού ανοίξεις εκεί το τηλέφωνό του. Γράφεις μία, και μπορείς να την αλλάξεις.", "From the professional's profile, after opening their phone number there. You write one, and you can change it."],
    body: [
      { steps: [
        ["Συνδέσου και άνοιξε το ραντεβού που πέρασε, ή το προφίλ του επαγγελματία. Χωρίς ραντεβού, άνοιξε πρώτα εκεί το τηλέφωνό του.", "Sign in and open the appointment that has passed, or the professional's profile. Without an appointment, open their phone number there first."],
        ["Πάτα «Γράψε κριτική», διάλεξε αστέρια και, αν θέλεις, γράψε δυο λόγια.", "Press “Write a review”, choose the stars and, if you like, add a few words."],
        ["Για να τη διορθώσεις, πάτα «Επεξεργασία κριτικής» στο ίδιο προφίλ. Τον πρώτο καιρό τη διορθώνεις όσες φορές θέλεις, και μετά πιο αραιά. Το προφίλ γράφει από πότε μπορείς, και εκεί τη σβήνεις.", "To correct it, press “Edit your review” on the same profile. At first you can correct it as often as you like, and later less often. The profile says from when you can, and you can delete it there too."],
      ] },
      { h: ["Τι βλέπουν οι άλλοι;", "What do others see?"] },
      { p: ["Τα αστέρια, το κείμενο και, στις νέες κριτικές, το μικρό σου όνομα με το αρχικό του επωνύμου, όπως «Μαρία Π.». Αν είχες ραντεβού, ρωτάμε και τέσσερα πράγματα με ένα πάτημα, για παράδειγμα αν ήταν στην ώρα του. Από αυτά φαίνονται μόνο τα σύνολα, όχι τι απάντησες.", "The stars, the text and, on new reviews, your first name with the initial of your surname, such as “Maria P.”. If you had an appointment, we also ask four things with one tap, for example whether they were on time. Only totals of those are shown, not what you answered."] },
      { h: ["Γιατί μετράνε διαφορετικά;", "Why do they count differently?"] },
      { list: [
        ["Επαληθευμένη: ο επαγγελματίας δέχτηκε ραντεβού στο Trustia, και η ώρα του πέρασε. Μετράει διπλά.", "Verified: the professional accepted an appointment on Trustia, and its time has passed. It counts double."],
        ["Από τους πρώτους πελάτες: ένας καινούριος επαγγελματίας ζήτησε τη γνώμη πελάτη που είχε πριν το Trustia. Μετράει μία φορά, μέχρι να μαζευτούν αρκετές νεότερες.", "From the first customers: a new professional asked a customer they had before Trustia. It counts once, until there are enough newer ones."],
        ["Είδε το τηλέφωνο στο Trustia: δεν ξέρουμε αν έγινε δουλειά. Μετράει μία φορά.", "Saw the phone number on Trustia: we do not know whether there was a job. It counts once."],
      ] },
      { p: ["Κανένας επαγγελματίας δεν μπορεί να σβήσει κριτική ή να πληρώσει για καλύτερη βαθμολογία.", "No professional can delete a review or pay for a better rating."] },
      { p: ["Αν μια κριτική είναι ψεύτικη, προσβλητική ή δείχνει προσωπικά στοιχεία, πάτα «Αναφορά» από κάτω της. Τη βλέπει άνθρωπος. Αν κατεβεί, ο συγγραφέας της μαθαίνει τον λόγο.", "If a review is fake, insulting or shows personal details, press “Report” under it. A person looks at it. If it is taken down, its author is told why."] },
    ],
    links: [{ href: "/reviews-policy", label: ["Όλοι οι κανόνες για τις κριτικές", "All the rules about reviews"] }],
    words: ["αξιολόγηση βαθμολογία αστέρια σχόλιο γνώμη διορθώνω κριτική λάθος αφήνω σβήσω διαγραφή κριτικής ψεύτικη επαληθευμένη σήμα όνομά μου φαίνεται ανώνυμη ανώνυμα", "rating stars comment feedback opinion delete remove review fake verified badge my name shown anonymous"],
  },
  {
    slug: "sign-in",
    for: "all",
    title: ["Δεν μπορώ να συνδεθώ ή δεν ήρθε το email", "I cannot sign in, or the email did not arrive"],
    short: ["Πάτα «Ξέχασες τον κωδικό;» στη σύνδεση και κοίτα και στα ανεπιθύμητα. Με Google δεν χρειάζεται κωδικός.", "Press “Forgot password?” on the sign-in page, and look in your spam folder too. With Google you need no password."],
    body: [
      { h: ["Ξέχασα τον κωδικό", "I forgot my password"] },
      { p: ["Στη σελίδα της σύνδεσης πάτα «Ξέχασες τον κωδικό;» και γράψε το email σου. Θα σου έρθει σύνδεσμος για νέο κωδικό, με τουλάχιστον 8 χαρακτήρες.", "On the sign-in page press “Forgot password?” and write your email. You get a link for a new password of at least 8 characters."] },
      { h: ["Δεν ήρθε το email", "The email did not arrive"] },
      { list: [
        ["Περίμενε λίγα λεπτά και κοίτα στα ανεπιθύμητα (spam) και στις «Προσφορές» του Gmail.", "Wait a few minutes and look in spam and in the “Promotions” tab of Gmail."],
        ["Έλεγξε ότι έγραψες σωστά τη διεύθυνση, και ότι είναι εκείνη με την οποία γράφτηκες.", "Check that you wrote the address correctly, and that it is the one you signed up with."],
        ["Ζήτα το ξανά. Ισχύει μόνο ο πιο πρόσφατος σύνδεσμος.", "Ask for it again. Only the newest link works."],
      ] },
      { h: ["Γράφτηκα με Google", "I signed up with Google"] },
      { p: ["Πάτα «Συνέχεια με Google» και διάλεξε τον ίδιο λογαριασμό. Δεν υπάρχει κωδικός του Trustia να θυμηθείς.", "Press “Continue with Google” and choose the same account. There is no Trustia password to remember."] },
      { h: ["Γράφτηκα τώρα και δεν με αφήνει", "I have just signed up and it does not let me in"] },
      { p: ["Πάτησε πρώτα τον σύνδεσμο στο email επιβεβαίωσης. Αν έληξε, κάνε ξανά εγγραφή με το ίδιο email για να έρθει νέος.", "First press the link in the confirmation email. If it has expired, sign up again with the same address to get a new one."] },
    ],
    links: [{ href: "/login", label: ["Σύνδεση", "Log in"] }],
    words: ["σύνδεση login κωδικός password ξέχασα χάθηκε λογαριασμός κλειδωμένος μπω επιβεβαίωση spam ανεπιθύμητα google facebook λάθος κωδικός επαναφορά", "login log in password forgot reset locked account confirmation spam google facebook wrong"],
  },
  {
    slug: "notifications",
    for: "all",
    title: ["Πώς ανοίγω ή κλείνω τις ειδοποιήσεις και τα email;", "How do I turn notifications and emails on or off?"],
    short: ["Του κινητού ανοίγουν στις κρατήσεις σου. Τα email τα ρυθμίζεις στο προφίλ σου.", "Phone notifications are turned on in your bookings. Emails are set in your profile."],
    body: [
      { h: ["Στο κινητό", "On your phone"] },
      { p: ["Είναι ειδοποίηση, σαν μήνυμα. Δεν κατεβάζεις εφαρμογή. Άνοιξε το Trustia από το κινητό, πήγαινε στις κρατήσεις σου και άνοιξε τις «Ειδοποιήσεις σε αυτή τη συσκευή». Κάθε συσκευή ανοίγει ξεχωριστά.", "It is a notification, like a message. There is no app to download. Open Trustia on your phone, go to your bookings and switch on “Notifications on this device”. Each device is switched on separately."] },
      { h: ["Σε Android", "On Android"] },
      { p: ["Ανοίγεις τον διακόπτη, πατάς ναι στην ερώτηση του κινητού και τελείωσες.", "Turn on the switch, say yes when the phone asks, and you are done."] },
      { h: ["Σε iPhone", "On an iPhone"] },
      { p: ["Χρειάζεται iOS 16.4 ή νεότερο, και πρώτα το εικονίδιο του Trustia στην οθόνη Αφετηρίας. Έχουμε οδηγό με εικόνες, πάτημα πάτημα.", "You need iOS 16.4 or later, and first the Trustia icon on the Home Screen. We have a guide with pictures, tap by tap."] },
      { h: ["Δεν έρχονται", "They do not arrive"] },
      { p: ["Αν γράφει ότι είναι κλειστές από τη συσκευή, άνοιξέ τες στις ρυθμίσεις του κινητού, για το Trustia ή για τον browser σου. Μετά πάτα «Στείλε μου μία δοκιμαστική».", "If it says they are off on the device, allow them in the settings of the phone, for Trustia or for your browser. Then press “Send me a test”."] },
      { p: SILENT_PHONE },
      { h: ["Email", "Emails"] },
      { p: ["Στο προφίλ σου υπάρχει διακόπτης για τα email των κρατήσεων. Καλύτερα να μένει ανοιχτός, αλλιώς μπορεί να χάσεις κάποια απάντηση. Τα νέα και οι προσφορές έρχονται μόνο αν τα έχεις ζητήσει.", "Your profile has a switch for the emails about bookings. It is better to keep it on, or you may miss an answer. News and offers come only if you asked for them."] },
    ],
    links: [{ href: "/help/iphone-icon", label: ["Οδηγός για iPhone", "Guide for iPhone"] }, { href: "/profile", label: ["Το Προφίλ μου", "My Profile"] }],
    words: ["ειδοποίηση notification push κινητό iphone android ήχος χτυπάει μήνυμα newsletter διαφημίσεις σταματήσω unsubscribe ενημέρωση", "push alert iphone android sound newsletter unsubscribe stop emails marketing"],
  },
  {
    slug: "iphone-icon",
    for: "all",
    title: ["Πώς βάζω το Trustia στην οθόνη του iPhone;", "How do I put Trustia on my iPhone's Home Screen?"],
    short: ["Σε πέντε βήματα, από το Safari. Δεν κατεβάζεις τίποτα, και μετά μπορείς να ανοίξεις τις ειδοποιήσεις.", "Five steps in Safari. There is nothing to download, and then you can turn on notifications."],
    body: [
      { pictures: IPHONE_ICON },
      { h: ["Και μετά;", "And then?"] },
      { p: SILENT_PHONE },
      { p: ["Σε Android δεν χρειάζεται τίποτα από αυτά: ανοίγεις τις ειδοποιήσεις από τις κρατήσεις σου.", "On Android none of this is needed: you turn on notifications in your bookings."] },
    ],
    links: [{ href: "/help/notifications", label: ["Όλα για τις ειδοποιήσεις", "All about notifications"] }],
    words: ["iphone ios safari εικονίδιο οθόνη αφετηρίας αρχική app εφαρμογή κατεβάσω εγκατάσταση appstore share home screen γραμμούλες web app pwa ειδοποιήσεις", "iphone ios safari icon home screen app download install app store share three lines web app pwa notifications"],
  },
  {
    slug: "delete-account",
    for: "all",
    title: ["Πώς διαγράφω τον λογαριασμό μου ή αλλάζω στοιχεία;", "How do I delete my account or change my details?"],
    short: ["Και τα δύο γίνονται στο προφίλ σου. Η διαγραφή είναι στο τέλος της σελίδας και δεν αναιρείται.", "Both are in your profile. Deleting is at the end of the page and cannot be undone."],
    body: [
      { h: ["Αλλαγή ονόματος, τηλεφώνου ή κωδικού", "Change your name, phone or password"] },
      { p: ["Οι πελάτες τα αλλάζουν στο «Το Προφίλ μου», οι επαγγελματίες στον πίνακά τους, στην καρτέλα «Προφίλ». Το email της σύνδεσης δεν αλλάζει από εκεί: γράψε μας.", "Customers change them in “My Profile”, professionals in their dashboard, in the tab “Profile”. The email you sign in with cannot be changed there: write to us."] },
      { h: ["Διαγραφή λογαριασμού", "Delete the account"] },
      { steps: [
        ["Άνοιξε το προφίλ σου και πήγαινε στο τέλος της σελίδας.", "Open your profile and go to the end of the page."],
        ["Πάτα «Θέλω να τον διαγράψω» και διάβασε τι σβήνεται και τι μένει.", "Press “I want to delete it” and read what is deleted and what is kept."],
        ["Βάλε το τικ και πάτα «Οριστική διαγραφή».", "Tick the box and press “Delete for good”."],
      ] },
      { p: ["Σβήνονται το όνομα, τα στοιχεία επικοινωνίας, οι φωτογραφίες και, για επαγγελματίες, όλο το προφίλ. Όσα ραντεβού δεν έγιναν ακόμα ακυρώνονται. Οι κριτικές που έγραψες μένουν χωρίς το όνομά σου.", "Your name, contact details and photos are deleted and, for professionals, the whole profile. Appointments still to come are cancelled. The reviews you wrote stay, without your name."] },
      { p: ["Αν είσαι επαγγελματίας και θέλεις μόνο ένα διάλειμμα, βάλε καλύτερα «Λειτουργία Διακοπών».", "If you are a professional and only want a break, use “Vacation Mode” instead."] },
    ],
    links: [
      { href: "/profile", label: ["Το Προφίλ μου", "My Profile"] },
      { href: "/privacy", label: ["Πολιτική Απορρήτου", "Privacy Policy"] },
    ],
    words: ["διαγραφή σβήσω κλείσω λογαριασμό απεγγραφή φύγω προσωπικά δεδομένα gdpr αλλαγή email τηλέφωνο κινητό δηλώσει όνομα", "delete remove close account leave personal data gdpr change email phone name"],
  },
  // ── Professionals ───────────────────────────────────────────
  {
    slug: "join-as-professional",
    for: "pro",
    title: ["Πώς γράφομαι ως επαγγελματίας και πόσο κοστίζει;", "How do I join as a professional, and what does it cost?"],
    short: ["Σταθερή συνδρομή χωρίς προμήθεια. Οι πρώτοι {free} μήνες είναι δωρεάν, και {early} για τους πρώτους {places}.", "A flat subscription with no commission. The first {free} months are free, and {early} for the first {places}."],
    body: [
      { steps: [
        ["Άνοιξε την εγγραφή επαγγελματία. Τον λογαριασμό τον φτιάχνεις στο τέλος, αν δεν έχεις.", "Open the registration for professionals. You create the account at the end, if you have none."],
        ["Διάλεξε τι δουλειά κάνεις, και αν κάνεις και κάτι άλλο.", "Choose what you do, and whether you do anything else."],
        ["Γράψε τα στοιχεία σου και πού πηγαίνεις, και δες αν είναι όλα σωστά. Δεν ζητάμε κάρτα, και η δωρεάν περίοδος ξεκινάει αμέσως.", "Write your details and where you go, and check that all is right. We ask for no card, and the free period starts at once."],
      ] },
      { p: ["Αν σταματήσεις στη μέση, κρατάμε τις απαντήσεις σου για μία μέρα, μόνο στη συσκευή σου.", "If you stop halfway, your answers are kept for one day, only on your own device."] },
      { h: ["Πόσο κοστίζει μετά;", "What does it cost afterwards?"] },
      { p: ["Η τιμή εξαρτάται από την κατηγορία και από το αν διαλέξεις 6 ή 12 μήνες. Είναι με ΦΠΑ. Ό,τι βγάζεις από τις δουλειές μένει όλο σε εσένα.", "The price depends on the category and on whether you choose 6 or 12 months. It includes VAT. Everything you earn from the jobs is yours."] },
      { h: ["Δεν βρίσκω τη δουλειά μου", "I cannot find my trade"] },
      { p: ["Πάτα «Δεν βρίσκω τη δουλειά μου» στην εγγραφή και γράψε τι κάνεις. Θα το διαβάσουμε και θα σου απαντήσουμε.", "Press “I can't find my trade” when you register and write what you do. We will look at it and answer you."] },
      { p: ["Σε επαγγέλματα που χρειάζονται άδεια, όπως υδραυλικοί και ηλεκτρολόγοι, τη δηλώνεις στην εγγραφή ή αργότερα από το προφίλ σου.", "In trades that need a licence, such as plumbers and electricians, you declare it when you register, or later in your profile."] },
    ],
    links: [
      { href: "/register/professional", label: ["Εγγραφή επαγγελματία", "Register as a professional"] },
      { href: "/professionals/pricing", label: ["Τιμές", "Prices"] },
    ],
    words: ["εγγραφή επαγγελματίας τιμή τιμολόγηση κοστίζει προμήθεια ποσοστό δοκιμή δωρεάν μήνες πλάνο γραφτώ μπω στο trustia δουλειά πελάτες άλλη κατηγορία λείπει", "register sign up price pricing commission percentage trial free months plan join get customers missing category"],
  },
  {
    slug: "not-in-search",
    for: "pro",
    title: ["Γιατί δεν με βρίσκουν στην αναζήτηση;", "Why can people not find me in the search?"],
    short: ["Συνήθως λείπει κάτι από το προφίλ, είναι ανοιχτές οι διακοπές, δεν έχεις διαλέξει την περιοχή ή έληξε η συνδρομή.", "Usually something is missing from the profile, vacation mode is on, the area is not selected, or the subscription has ended."],
    body: [
      { p: ["Δες αυτά με τη σειρά, στον πίνακά σου:", "Check these in order, in your dashboard:"] },
      { steps: [
        ["«Επισκόπηση»: γράφει αν το προφίλ σου είναι ορατό και τι λείπει.", "“Overview”: it says whether your profile is visible and what is missing."],
        ["«Προφίλ», «Λειτουργία Διακοπών»: όσο είναι ανοιχτή δεν εμφανίζεσαι. Κλείνει μόνη της στην ημερομηνία λήξης.", "“Profile”, “Vacation Mode”: while it is on you do not appear. It ends by itself on the last day."],
        ["«Περιοχές»: αν έχεις διαλέξει περιοχές, εμφανίζεσαι μόνο σε αυτές. Αν δεν έχεις διαλέξει καμία, εμφανίζεσαι έως 60 χλμ. από την έδρα σου.", "“Areas”: if you selected areas, you appear only there. If you selected none, you appear up to 60 km from your base."],
        ["«Συνδρομή»: {grace} μέρες μετά τη λήξη, το προφίλ βγαίνει από την αναζήτηση. Δεν σβήνεται και επιστρέφει με την ανανέωση.", "“Subscription”: {grace} days after it ends, the profile leaves the search. It is not deleted, and it returns when you renew."],
      ] },
      { h: ["Εμφανίζομαι, αλλά χαμηλά", "I appear, but far down"] },
      { p: ["Η σειρά βγαίνει από τα αστέρια και από το πόσες κριτικές έχεις: λίγες μετράνε λιγότερο, και όσες προέρχονται από κράτηση μετράνε περισσότερο. Στα νέα μέλη, που δεν έχουν ακόμα κριτικές, κρατάμε μερικές θέσεις ανάμεσά τους για τους πρώτους 6 μήνες. Καμία θέση δεν πουλιέται.", "The order comes from the stars and from how many reviews you have: a few count for less, and those after a booking count for more. For new members, who have no reviews yet, we keep some places among them for the first 6 months. No place is for sale."] },
      { h: ["Απάντα γρήγορα. Ζήτα κριτική. Ανέβα στη λίστα.", "Answer fast. Ask for a review. Move up the list."] },
      { list: [
        ["Απαντάς μέσα σε 24 ώρες σε 8 από τα 10 αιτήματα, με τουλάχιστον 3 πελάτες σε 90 μέρες.", "You answer 8 of 10 requests within 24 hours, with at least 3 customers in 90 days."],
        ["Έχεις κριτική των τελευταίων 90 ημερών από κράτηση ή από πρόσκλησή σου.", "You have a review of the last 90 days after a booking or from your invitation."],
        ["Το προφίλ σου έχει φωτογραφία, περιγραφή, τιμή και μια δουλειά σου.", "Your profile has a photo, a description, a price and one of your jobs."],
        ["Τουλάχιστον 3 άνθρωποι με λογαριασμό ήρθαν από το QR ή το link σου σε 30 μέρες.", "At least 3 people with an account came from your QR or link in 30 days."],
      ] },
      { p: ["Κάθε ένα σε ανεβάζει λίγο, και μετράνε έως τρία. Δεν έχει σημασία τι αστέρια έβαλαν αυτοί οι πελάτες. Δεν περνάς κάποιον που έχει καθαρά καλύτερες κριτικές.", "Each one moves you up a little, and up to three count. It does not matter how many stars these customers gave. You do not pass somebody with clearly better reviews."] },
      { p: ["Βοηθούν μια καθαρή φωτογραφία, περιγραφή, τιμές, φωτογραφίες από δουλειές και κριτικές, κυρίως οι επαληθευμένες.", "What helps: a clear photo, a description, prices, photos of your work and reviews, above all verified ones."] },
    ],
    links: [
      { href: "/dashboard", label: ["Ο πίνακάς μου", "My dashboard"] },
      { href: "/dashboard?tab=areas", label: ["Οι περιοχές μου", "My areas"] },
    ],
    words: ["δεν εμφανίζομαι δεν φαίνεται φαίνομαι με βλέπουν προφίλ κρυφό ορατό εξαφανίστηκα αναζήτηση αποτελέσματα περιοχές περιοχή χιλιόμετρα διακοπές θέση ψηλά κατάταξη google", "not showing not visible hidden invisible disappeared search results areas area kilometres km vacation ranking higher position"],
  },
  {
    slug: "professional-profile",
    for: "pro",
    title: ["Πώς αλλάζω το επαγγελματικό προφίλ ή την κατηγορία μου;", "How do I change my professional profile or category?"],
    short: ["Στον πίνακά σου, στην καρτέλα «Προφίλ». Στο τέλος πάτα «Αποθήκευση Αλλαγών».", "In your dashboard, in the tab “Profile”. Press “Save Changes” when you finish."],
    body: [
      { list: [
        ["Φωτογραφία, όνομα, τηλέφωνο, πόλη, περιγραφή έως 500 χαρακτήρες και τιμή: στην κορυφή της καρτέλας.", "Photo, name, phone, city, a description of up to 500 characters and price: at the top of the tab."],
        ["Υπηρεσίες με διάρκεια και τιμή: στον «Κατάλογο Υπηρεσιών». Αν αφήσεις την τιμή κενή, γράφει «Κατόπιν συνεννόησης». Με 0 γράφει «Δωρεάν».", "Services with duration and price: in the “Services Catalog”. An empty price is shown as “By agreement”, and 0 as “Free”."],
        ["Έως 20 φωτογραφίες από δουλειές, και ζευγάρια πριν και μετά: πιο κάτω.", "Up to 20 photos of your work, and before and after pairs: further down."],
        ["Άδεια, στα επαγγέλματα που χρειάζεται: γράφεις τον αριθμό και ποιος την έδωσε. Τον αριθμό δεν τον βλέπουν οι πελάτες.", "Licence, in trades that need one: write the number and who issued it. Customers do not see the number."],
        ["Σελίδα με εξώφυλλο, λογότυπο και ομάδα: στην καρτέλα «Επιχείρηση».", "A page with a cover, a logo and your team: in the tab “Business”."],
      ] },
      { h: ["Αλλαγή κατηγορίας", "Changing category"] },
      { p: ["Πάτα «Αλλαγή κατηγορίας» και διάλεξε. Γίνεται αμέσως αν η νέα έχει την ίδια συνδρομή και δεν έχεις ακόμα ραντεβού ή κριτικές. Αλλιώς γράψε μας, γιατί οι κριτικές μιας δουλειάς δεν ισχύουν για άλλη.", "Press “Change category” and choose. It happens at once if the new one has the same subscription and you have no appointments or reviews yet. Otherwise write to us, because the reviews of one trade say nothing about another."] },
      { h: ["Το QR μου", "My QR code"] },
      { p: ["Είναι στην «Επισκόπηση», μαζί με κάρτες για εκτύπωση. Δεν λήγει. Αν όμως αλλάξεις το όνομά σου, αλλάζει η διεύθυνση του προφίλ και πρέπει να τυπώσεις νέες.", "It is in the “Overview”, with cards to print. It never expires. But if you change your name, the address of the profile changes and you need to print new ones."] },
    ],
    links: [{ href: "/dashboard?tab=profile", label: ["Επεξεργασία προφίλ", "Edit my profile"] }],
    words: ["φωτογραφία ανέβασμα πού βάζω βιογραφικό περιγραφή υπηρεσίες τιμές κατάλογος portfolio πριν μετά άδεια λογότυπο ομάδα qr κάρτες επάγγελμα ειδικότητα αλλάξω", "photo upload bio description services prices catalogue portfolio before after licence license logo team qr cards trade profession"],
  },
  {
    slug: "answer-requests",
    for: "pro",
    title: ["Πώς απαντάω σε αιτήματα για ραντεβού;", "How do I answer appointment requests?"],
    short: ["Στην καρτέλα «Κρατήσεις»: «Δέχομαι», «Δεν μπορώ» ή «Μπορώ άλλη ώρα». Έχεις έως {answer} ώρες.", "In the tab “Bookings”: “Accept”, “I can't” or “I can do another time”. You have up to {answer} hours."],
    body: [
      { list: [
        ["Κάθε αίτημα γράφει «Απάντησε έως». Αν το ραντεβού είναι κοντά, ο χρόνος είναι λιγότερος.", "Every request says “Answer by”. If the appointment is near, the time is shorter."],
        ["Κανένα ραντεβού δεν κλείνει χωρίς το δικό σου «Δέχομαι». Αν δεν απαντήσεις, το αίτημα κλείνει μόνο του και ο πελάτης βλέπει άλλους.", "No appointment is booked without your “Accept”. If you do not answer, the request closes by itself and the customer sees others."],
        ["Αν ο πελάτης έβαλε φωτογραφίες του προβλήματος, τις βλέπεις στη σελίδα του αιτήματος πριν απαντήσεις.", "If the customer added photos of the problem, you see them on the page of the request before you answer."],
        ["Με το «Δεν μπορώ» διαλέγεις έναν λόγο. Ο πελάτης ειδοποιείται αμέσως.", "With “I can't” you choose a reason. The customer is told at once."],
      ] },
      { h: ["Μετά τη δουλειά", "After the job"] },
      { p: ["Ο πελάτης παίρνει ένα μήνυμα ότι μπορεί να γράψει κριτική, που μετράει διπλά. Δείξε του και το QR στη σελίδα του ραντεβού.", "The customer gets one message that they can write a review, which counts double. Show them the QR code on the page of the appointment too."] },
      { h: ["Πώς δέχομαι ραντεβού και σε ποιες ώρες;", "How do I take appointments, and at which hours?"] },
      { p: ["Τα περισσότερα επαγγέλματα δουλεύουν μόνο με τηλέφωνο. Αν το δικό σου δέχεται ραντεβού από το site, στο «Προφίλ», «Τρόπος Κρατήσεων», διαλέγεις «Μόνο με τηλέφωνο», «Ραντεβού με ημέρα» ή «Ραντεβού με ώρα». Με το τελευταίο ανοίγει η καρτέλα «Διαθεσιμότητα» για ωράριο και μέρες που δεν δουλεύεις. Χρειάζεται και τουλάχιστον μία υπηρεσία.", "Most trades work by phone only. If yours takes bookings on the site, in “Profile”, under “Booking Mode”, you choose “By phone only”, “Booking by day” or “Booking by time”. The last one opens the tab “Availability” for your hours and days off. It also needs at least one service."] },
    ],
    links: [{ href: "/dashboard?tab=bookings", label: ["Οι κρατήσεις μου ως επαγγελματίας", "My bookings as a professional"] }],
    words: ["αίτημα πελάτη αποδοχή αποδεχτώ απόρριψη απορρίψω επιβεβαίωση ωράριο ωράριό βάζω ώρες ημερολόγιο διαθεσιμότητα μέρες ρεπό αργία τρόπος κράτησης online μόνο τηλέφωνα παίρνω κρατήσεις", "accept decline reject confirm customer request schedule working hours opening calendar availability day off holiday booking mode"],
  },
  {
    slug: "get-reviews",
    for: "pro",
    title: ["Πώς ζητάω κριτικές και τι κάνω με μια κακή;", "How do I ask for reviews, and what about a bad one?"],
    short: ["Μετά τη δουλειά δείξε το QR ή στείλε τον σύνδεσμο. Σε μια κακή κριτική απαντάς δημόσια, αλλά δεν τη σβήνεις.", "After the job show the QR code or send the link. You can answer a bad review in public, but not delete it."],
    body: [
      { h: ["Ραντεβού που κλείστηκε στο Trustia", "Appointments booked on Trustia"] },
      { p: ["Δείξε στον πελάτη το QR στη σελίδα του ραντεβού. Η κριτική του φαίνεται ότι είναι από κράτηση και μετράει διπλά.", "Show the customer the QR code on the page of the appointment. Their review is marked as coming from a booking and counts double."] },
      { h: ["Δουλειές που έκλεισαν με τηλέφωνο", "Jobs agreed by phone"] },
      { p: ["Στην καρτέλα «Κριτικές» έχεις ένα QR και έναν σύνδεσμο, ίδια για όλους. Κριτική γράφει όποιος άνοιξε το τηλέφωνό σου στο Trustia. Αν σε βρήκε αλλιώς, ζήτα του να το ανοίξει εκεί πρώτα.", "In the tab “Reviews” there is one QR code and one link, the same for everyone. Those who opened your phone number on Trustia can write. If a customer found you some other way, ask them to open it there first."] },
      { h: ["Οι πρώτες σου κριτικές", "Your first reviews"] },
      { p: ["Μόλις ξεκινάς; Στην καρτέλα «Κριτικές» γράψε το email ενός πελάτη που είχες πριν το Trustia και στείλε του τον σύνδεσμο. Εκεί βλέπεις πόσοι σου μένουν. Η κριτική γράφει «Από τους πρώτους πελάτες».", "Just starting? In the tab “Reviews” write the email of a customer you had before Trustia and send them the link. There you see how many you have left. The review says “From the first customers”."] },
      { h: ["Μπορώ να ξεχωρίσω μια κριτική;", "Can I show one review first?"] },
      { p: ["Ναι. Στην καρτέλα «Κριτικές» πάτα «Βάλ’ την πρώτη». Στο προφίλ γράφει ότι την ξεχώρισες εσύ. Οι άλλες φαίνονται όλες, και τα αστέρια δεν αλλάζουν.", "Yes. In the tab “Reviews” press “Show it first”. The profile says that you picked it. All the others still show, and the stars do not change."] },
      { h: ["Πήρα κακή κριτική", "I got a bad review"] },
      { p: ["Πάτα «Απάντησε δημόσια» και γράψε ήρεμα τη δική σου πλευρά. Οι επόμενοι πελάτες κοιτάνε και πώς απαντάς.", "Press “Answer in public” and calmly write your side. The next customers also look at how you answer."] },
      { p: ["Το Trustia δεν κρίνει ποιος έχει δίκιο, και δεν σβήνουμε κριτικές επειδή είναι κακές. Αν μια κριτική είναι ψεύτικη ή προσβλητική, άνοιξε το προφίλ σου όπως το βλέπουν οι πελάτες, πάτα «Αναφορά» κάτω από την κριτική και γράψε γιατί. Θα τη δει άνθρωπος.", "Trustia does not judge who is right, and we do not remove reviews for being bad. If a review is fake or offensive, open your profile as customers see it, press “Report” under the review and write why. A person will look at it."] },
    ],
    links: [
      { href: "/dashboard?tab=reviews", label: ["Οι κριτικές μου", "My reviews"] },
      { href: "/reviews-policy", label: ["Οι κανόνες για τις κριτικές", "The rules about reviews"] },
    ],
    words: ["αξιολογήσεις αστέρια πρόσκληση σύνδεσμος qr αρνητική ψεύτικη άδικη σβήσετε αφαίρεση απάντηση σε κριτική βαθμολογία προσβλητική", "ratings stars invitation link qr negative unfair fake remove delete reply offensive"],
  },
  {
    slug: "subscription",
    for: "pro",
    title: ["Συνδρομή: πότε λήγει, πώς πληρώνω, πώς σταματάω;", "Subscription: when does it end, how do I pay, how do I stop?"],
    short: ["Όλα είναι στην καρτέλα «Συνδρομή». Δεν ανανεώνεται μόνη της, οπότε για να σταματήσεις δεν κάνεις τίποτα.", "Everything is in the tab “Subscription”. It does not renew by itself, so to stop you do nothing."],
    body: [
      { p: ["Όσο το Trustia είναι σε δοκιμαστική λειτουργία (demo), οι πληρωμές είναι παράδειγμα και δεν χρεώνεται κανείς.", "While Trustia is a demo, the payments are an example and nobody is charged."] },
      { h: ["Πότε λήγει;", "When does it end?"] },
      { p: ["Η καρτέλα γράφει την έναρξη, τη λήξη και πόσες μέρες μένουν. Εκεί αλλάζεις και πλάνο.", "The tab shows the start, the end and how many days are left. You can also change the plan there."] },
      { h: ["Τι γίνεται αν λήξει;", "What happens when it ends?"] },
      { p: ["Για {grace} μέρες δεν αλλάζει τίποτα. Μετά το προφίλ βγαίνει από την αναζήτηση, αλλά δεν σβήνεται: κριτικές και φωτογραφίες σε περιμένουν.", "For {grace} days nothing changes. Then the profile leaves the search, but it is not deleted: your reviews and photos wait for you."] },
      { h: ["Θέλω να σταματήσω", "I want to stop"] },
      { p: ["Δεν υπάρχει αυτόματη χρέωση, άρα δεν χρειάζεται ακύρωση. Για να φύγεις τελείως, διάγραψε τον λογαριασμό σου από το τέλος της καρτέλας «Προφίλ». Για ερωτήσεις για συγκεκριμένη πληρωμή, γράψε μας.", "There is no automatic charge, so there is nothing to cancel. To leave completely, delete your account at the end of the tab “Profile”. For questions about a particular payment, write to us."] },
    ],
    links: [
      { href: "/dashboard?tab=subscription", label: ["Η συνδρομή μου", "My subscription"] },
      { href: "/professionals/pricing", label: ["Τιμές", "Prices"] },
    ],
    words: ["πληρωμή πληρώσω τρόποι πληρωμής τρόπους κάρτα iris τράπεζα τιμολόγιο απόδειξη λήξη ανανέωση ακύρωση συνδρομής διακοπή χρέωση χρεώθηκα πλάνο ετήσιο δωρεάν περίοδος τελειώνει", "payment pay card bank invoice receipt expiry renew renewal cancel subscription stop charged plan annual trial ends"],
  },
  {
    slug: "about-the-demo",
    for: "all",
    title: ["Είναι αληθινά τα προφίλ; Πώς σας βρίσκω;", "Are the profiles real? How do I reach you?"],
    short: ["Το Trustia είναι ακόμα demo και τα περισσότερα προφίλ είναι φανταστικά. Για οτιδήποτε άλλο, γράψε μας.", "Trustia is still a demo and most profiles are made up. For anything else, write to us."],
    body: [
      { p: ["Τα φανταστικά προφίλ υπάρχουν για να δοκιμάσεις το site. Αν στείλεις αίτημα σε ένα από αυτά, δεν θα απαντήσει άνθρωπος: διαλέγεις εσύ την απάντηση, για να δεις τι γίνεται μετά.", "The made-up profiles are there so that you can try the site. If you send a request to one of them, no person will answer: you choose the answer yourself, to see what happens next."] },
      { h: ["Επικοινωνία", "Contact"] },
      { p: ["Δεν έχουμε τηλεφωνικό κέντρο. Γράψε μας από τη φόρμα και σου απαντάει άνθρωπος, συνήθως σε 2 εργάσιμες. Δεχόμαστε έως 5 μηνύματα τη μέρα από κάθε email.", "We have no call centre. Write to us with the form and a person answers you, usually within 2 working days. We accept up to 5 messages a day from each email address."] },
    ],
    links: [{ href: "/contact", label: ["Επικοινωνία", "Contact"] }],
    words: ["demo δοκιμαστικό ψεύτικα προφίλ αληθινοί πραγματικοί επαγγελματίες σας πάρω υποστήριξη τηλέφωνο εταιρείας επικοινωνήσω υπάλληλος άνθρωπος μιλήσω ποιοι είστε", "demo test fake profiles real support helpline talk human person who are you contact"],
  },
];

export const articleBySlug = (slug: string) => ARTICLES.find((a) => a.slug === slug);

/** One of the two languages */
export const inLocale = (text: Text, locale: string) => text[locale === "en" ? 1 : 0];

/** All the text of the body, for the search */
export function bodyText(article: Article, locale: string): string {
  return article.body.flatMap((b) => ("p" in b ? [b.p] : "h" in b ? [b.h] : "steps" in b ? b.steps : "list" in b ? b.list : b.pictures.flatMap((s) => (s.more ? [s.press, s.more] : [s.press]))))
    .map((t) => inLocale(t, locale)).join(" ");
}
