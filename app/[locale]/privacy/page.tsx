// app/[locale]/privacy/page.tsx — Πολιτική Απορρήτου / Privacy Policy
import ObjectPicture from "@/components/three/ObjectPicture";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Link } from "@/i18n/navigation";
import { setRequestLocale } from "next-intl/server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata({
    locale, path: "/privacy",
    title: locale === "en" ? "Privacy Policy" : "Πολιτική Απορρήτου",
    description: locale === "en"
      ? "Which of your details Trustia.gr keeps, why, for how long, and how to ask to see or delete them."
      : "Ποια στοιχεία σου κρατά το Trustia.gr, γιατί, για πόσο, και πώς ζητάς να τα δεις ή να διαγραφούν.",
  });
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The Greek text is the one that applies: change it first, then the English beside it
  const say = (el: string, en: string) => (locale === "en" ? en : el);
  return (
    <div style={{ maxWidth: "760px", margin: "0 auto", padding: "4rem 1.5rem" }}>
      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
        {say("Νομικά", "Legal")}
      </p>
      <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)", fontWeight: 800, color: "var(--color-text)", margin: "0 0 1rem" }}>
        {say("Πολιτική Απορρήτου", "Privacy Policy")}
      </h1>
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", marginBottom: "2.5rem" }}>
        {say("Τελευταία ενημέρωση: Δεκέμβριος 2026", "Last updated: December 2026")}
      </p>

      <div
        style={{
          backgroundColor: "color-mix(in srgb, var(--color-accent) 8%, transparent)",
          border:          "1.5px solid color-mix(in srgb, var(--color-accent) 30%, transparent)",
          borderRadius:    "12px",
          padding:         "1.25rem 1.5rem",
          marginBottom:    "2.5rem",
          display:         "flex",
          gap:             "0.75rem",
          alignItems:      "flex-start",
        }}
      >
        <div style={{ flexShrink: 0 }}><ObjectPicture name="cone" size={56} /></div>
        <div>
          <p style={{ fontWeight: 700, color: "var(--color-warning-text)", margin: "0 0 0.25rem" }}>
            {say("Σε εξέλιξη", "In progress")}
          </p>
          <p style={{ fontSize: "0.875rem", color: "var(--color-warning-text)", margin: 0, lineHeight: 1.6 }}>
            {say("Η πλήρης Πολιτική Απορρήτου (GDPR-συμβατή) βρίσκεται σε νομική επεξεργασία. Για ερωτήσεις:", "The full Privacy Policy (GDPR compliant) is still going through legal drafting. For questions:")}{" "}
            <a href="mailto:info@trustia.gr" style={{ color: "var(--color-warning-text)", fontWeight: 700 }}>
              info@trustia.gr
            </a>
          </p>
        </div>
      </div>

      {/* A plain link: /el/… also remembers the language, which a page change inside the site does not */}
      {locale === "en" && (
        <p style={{ fontSize: "0.9375rem", color: "var(--color-text-muted)", margin: "0 0 1.5rem", lineHeight: 1.6 }}>
          This is a translation, to help you read. If the two differ, the{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/el/privacy" hrefLang="el" style={{ color: "var(--color-primary-text)" }}>Greek text</a> applies.
        </p>
      )}
      <section style={{ lineHeight: 1.8, color: "var(--color-text)", fontSize: "0.9375rem" }}>
        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("1. Υπεύθυνος Επεξεργασίας", "1. Data controller")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Trustia.gr · Θεσσαλονίκη, Ελλάδα ·", "Trustia.gr · Thessaloniki, Greece ·")}{" "}
          <a href="mailto:info@trustia.gr" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>info@trustia.gr</a>
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("2. Δεδομένα που Συλλέγουμε", "2. Data we collect")}</h2>
        <ul style={{ marginBottom: "1.5rem", paddingLeft: "1.25rem" }}>
          <li>{say("Ονοματεπώνυμο, email, τηλέφωνο κατά την εγγραφή", "Full name, email and phone number when you register")}</li>
          <li>{say("Τοποθεσία (πόλη / περιοχή) για αποτελέσματα αναζήτησης. Αν πατήσετε «Κοντά μου», η θέση της συσκευής σας, κατά προσέγγιση 1 χιλιομέτρου, στέλνεται μία φορά για να βρούμε το κοντινότερο μέρος και δεν κρατιέται. Η αναζήτηση γίνεται με το όνομα του μέρους", "Location (city / area) for search results. If you press \"Near me\", the position of your device, to about 1 kilometre, is sent once to find the closest place and is not kept. The search then uses the name of that place")}</li>
          <li>{say("Για επαγγελματίες, αν το συμπληρώσετε: ποιος σας μίλησε για εμάς. Το βλέπουν μόνο η διαχείριση και εσείς, και σβήνεται μαζί με τον λογαριασμό", "For professionals, if you fill it in: who told you about us. Only the administrators and you can see it, and it is deleted with the account")}</li>
          <li>{say("Για επαγγελματίες που χρειάζονται άδεια: ο αριθμός της και ποιος την έδωσε. Δημόσια φαίνεται μόνο αν δηλώθηκε και αν την ελέγξαμε", "For professionals who need a licence: its number and who issued it. The public only sees whether it was declared and whether we checked it")}</li>
          <li>{say("Αν ανοίξετε τις ειδοποιήσεις στο κινητό: η διεύθυνση της συσκευής στην υπηρεσία ειδοποιήσεων (Google, Apple, Mozilla ή Microsoft). Το μήνυμα περνάει από εκεί κρυπτογραφημένο. Σβήνεται όταν τις κλείσετε ή αποσυνδεθείτε", "If you turn on notifications on your phone: the address of your device at the notification service (Google, Apple, Mozilla or Microsoft). Messages pass through it encrypted. The address is deleted when you turn notifications off or sign out")}</li>
          <li>{say("Αν ζητήσετε ετήσια υπενθύμιση για service: για ποια υπηρεσία και από πότε. Σβήνεται μόλις την κλείσετε", "If you ask for a yearly service reminder: for which service and from when. Deleted as soon as you turn it off")}</li>
          <li>{say("Αν γράψετε κριτική: δίπλα της φαίνονται δημόσια το μικρό σας όνομα και το αρχικό του επιθέτου. Αν διαγράψετε τον λογαριασμό σας, το όνομα φεύγει", "If you write a review: your first name and the initial of your last name appear beside it in public. If you delete your account, the name goes away")}</li>
          <li>{say("Αν ένας επαγγελματίας σας ζητήσει μια πρώτη κριτική: το email που έγραψε για εσάς, ώστε να ανοίγετε τον σύνδεσμο μόνο εσείς. Δεν σας γράφουμε εκεί. Σβήνεται μόλις γράψετε την κριτική, αν ακυρωθεί ο σύνδεσμος ή μετά από 30 μέρες", "If a professional asks you for a first review: the email they wrote for you, so that only you can open the link. We do not write to it. It is deleted once you write the review, if the link is cancelled, or after 30 days")}</li>
          <li>{say("Αν στείλετε αίτημα κράτησης: ο επαγγελματίας του αιτήματος βλέπει το όνομα, το email και, αν το δώσατε, το τηλέφωνό σας. Αν πει όχι, δεν απαντήσει ή το ραντεβού ακυρωθεί, το email και το τηλέφωνο παύουν να φαίνονται. Μπορεί να τα έχει ήδη σημειώσει", "If you send a booking request: the professional you asked sees your name, your email and, if you gave it, your phone number. If they say no, do not answer or the booking is cancelled, the email and phone number are no longer shown. They may already have written them down")}</li>
          <li>{say("Αν προσθέσετε φωτογραφία σε αίτημα κράτησης: τη βλέπουν μόνο ο επαγγελματίας του αιτήματος και, αν χρειαστεί, ο διαχειριστής. Αφαιρούμε την τοποθεσία λήψης πριν σταλεί. Σβήνεται 30 μέρες μετά το ραντεβού, 3 μέρες αφού κλείσει ένα αίτημα που δεν προχώρησε, ή νωρίτερα αν τη σβήσετε εσείς. Όπως κάθε φωτογραφία που στέλνετε σε κάποιον, ο επαγγελματίας μπορεί να την έχει ήδη αποθηκεύσει", "If you add a photo to a booking request: only the professional you asked and, if needed, an administrator can see it. We remove the place where it was taken before it is sent. It is deleted 30 days after the appointment, 3 days after a request that did not go ahead closes, or earlier if you delete it yourself. As with any photo you send to someone, the professional may already have saved it")}</li>
          <li>{say("Δεδομένα χρήσης (σελίδες που επισκεφθήκατε, αναζητήσεις)", "Usage data (pages you visited, searches)")}</li>
          <li>{say("Ιστορικό του λογαριασμού: πότε έγινε η εγγραφή, κάθε κράτηση και η απάντησή της, κάθε κριτική, και ποιου επαγγελματία το τηλέφωνο ζητήσατε να δείτε, πότε και για ποια δουλειά ψάχνατε. Το τελευταίο διαγράφεται μετά από 12 μήνες", "History of your account: when you registered, every booking and the answer to it, every review, and which professional's phone number you asked to see, when, and which service you were searching for. The last one is deleted after 12 months")}</li>
          {/* link_customers, migration 152 */}
          <li>{say("Αν ανοίξετε προφίλ από το link ή το QR του ίδιου του επαγγελματία ενώ είστε συνδεδεμένοι: ότι ήρθατε από εκεί. Ο επαγγελματίας δεν βλέπει ποιος ήρθε, και διαγράφεται μετά από 30 ημέρες", "If you open a profile from the professional's own link or QR while signed in: that you came from there. The professional does not see who came, and it is deleted after 30 days")}</li>
          <li>{say("Κάθε «ναι» ή «όχι» στα νέα και τις προσφορές, με την ημερομηνία και το κείμενο που είδατε", "Every \"yes\" or \"no\" to news and offers, with the date and the text you saw")}</li>
          <li>{say("Αν διαγράψετε επαγγελματικό λογαριασμό: για 2 χρόνια ένας κωδικός που βγαίνει από το email, όχι το ίδιο το email, ώστε η δωρεάν περίοδος να δίνεται μία φορά", "If you delete a professional account: for 2 years, a code made from your email, not the email itself, so that the free period is given only once")}</li>
          <li>{say("Αν ο επαγγελματικός λογαριασμός που διαγράψατε είχε μέσο όρο κάτω από 3,5 αστέρια: για 12 μήνες ένας κωδικός που βγαίνει από το email, ο μέσος όρος, ο αριθμός των κριτικών και η ημερομηνία. Αν ξαναγραφτείτε με το ίδιο email, το βλέπει η διαχείριση και το νέο προφίλ μπορεί να γράφει «Ήταν μέλος και παλιότερα»", "If the professional account you deleted had an average under 3.5 stars: for 12 months, a code made from your email, the average, the number of reviews and the date. If you register again with the same email, our staff sees it and the new profile may say \"Was a member before\"")}</li>
          <li>{say("Αν κρύψουμε ένα προφίλ ή ζητήσετε αλλαγή ονόματος: η αιτία, όσα μας γράψατε και η απόφαση. Σβήνονται 12 μήνες αφού κλείσει η υπόθεση, ή με τη διαγραφή του λογαριασμού", "If we hide a profile or you ask for a change of name: the reason, what you wrote to us and the decision. Deleted 12 months after the case closes, or when you delete the account")}</li>
          <li>{say("Αν κάποιος μας αναφέρει ότι κινδύνεψε από εσάς: το όνομα, το τηλέφωνο και το email σας, για 12 μήνες από την αναφορά, ακόμα κι αν διαγράψετε τον λογαριασμό σας, για την περίπτωση που τα ζητήσουν οι αρχές. Τα βλέπουν μόνο οι γενικοί διαχειριστές. Αν απορρίψουμε την αναφορά, σβήνονται αμέσως", "If somebody reports to us that you put them in danger: your name, phone and email, for 12 months from the report, even if you delete your account, in case the authorities ask for them. Only the general administrators see them. If we dismiss the report, they are deleted at once")}</li>
          <li>{say("Αν στείλετε αίτημα κράτησης: ο επαγγελματίας βλέπει αν ο λογαριασμός σας είναι νέος ή πόσα ραντεβού έχετε κάνει.", "If you send a booking request: the professional sees whether your account is new, or how many appointments you have had.")}</li>
          <li>{say("Στοιχεία σύνδεσης: διεύθυνση IP και είδος συσκευής, για την ασφάλεια του λογαριασμού", "Sign-in details: IP address and type of device, for the security of the account")}</li>
          <li>{say("Μηνύματα που μας στείλατε από τη σελίδα επικοινωνίας και αναφορές που κάνατε: μένουν και αφού διαγράψετε τον λογαριασμό σας. Ζητήστε μας να τα σβήσουμε", "Messages you sent us from the contact page and reports you made: they stay after you delete your account. Ask us and we delete them")}</li>
        </ul>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("3. Χρήση Δεδομένων", "3. How we use it")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Τα δεδομένα χρησιμοποιούνται αποκλειστικά για τη λειτουργία της πλατφόρμας, τη σύνδεση επαγγελματιών–πελατών και (με συγκατάθεση) για ενημερωτικά email. Το ιστορικό το βλέπει μόνο η διαχείριση του Trustia.gr, για υποστήριξη και για να ζητά κριτική μετά από μια συνεργασία.", "We use the data only to run the platform, to connect professionals and customers and, with your consent, to send you news by email. Only the administrators of Trustia.gr see the history, for support and to ask for a review after a job.")}
        </p>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Νέα και προσφορές στέλνουμε μόνο αν έχετε πει «ναι», και μόνο για το Trustia.gr: δεν δίνουμε το email σας σε άλλες επιχειρήσεις για διαφήμιση. Αλλάζετε γνώμη όποτε θέλετε, στα «Email που λαμβάνω» του προφίλ σας.", "We send news and offers only if you have said \"yes\", and only about Trustia.gr: we do not give your email to other businesses for advertising. You can change your mind at any time, under \"Emails I receive\" in your profile.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("4. Δικαιώματά σας (GDPR)", "4. Your rights (GDPR)")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Δικαίωμα πρόσβασης, διόρθωσης, διαγραφής, φορητότητας και εναντίωσης. Επικοινωνήστε στο", "You have the right to access, correct, delete and move your data, and to object to its use. Write to")}{" "}
          <a href="mailto:info@trustia.gr" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>info@trustia.gr</a>.
        </p>
      </section>

      <div style={{ marginTop: "2.5rem", paddingTop: "1.5rem", borderTop: "1px solid var(--color-border)" }}>
        <Link href="/" style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
          {say("← Αρχική", "← Home")}
        </Link>
      </div>
    </div>
  );
}
