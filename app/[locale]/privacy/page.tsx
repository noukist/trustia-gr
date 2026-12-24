// app/[locale]/privacy/page.tsx — Πολιτική Απορρήτου / Privacy Policy
import ObjectPicture from "@/components/three/ObjectPicture";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { setRequestLocale } from "next-intl/server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "en" ? "Privacy Policy" : "Πολιτική Απορρήτου",
  };
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main style={{ maxWidth: "760px", margin: "0 auto", padding: "4rem 1.5rem" }}>
      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
        Νομικά
      </p>
      <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)", fontWeight: 800, color: "var(--color-text)", margin: "0 0 1rem" }}>
        Πολιτική Απορρήτου
      </h1>
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", marginBottom: "2.5rem" }}>
        Τελευταία ενημέρωση: Δεκέμβριος 2026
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
            Σε εξέλιξη
          </p>
          <p style={{ fontSize: "0.875rem", color: "var(--color-warning-text)", margin: 0, lineHeight: 1.6 }}>
            Η πλήρης Πολιτική Απορρήτου (GDPR-συμβατή) βρίσκεται σε νομική επεξεργασία.
            Για ερωτήσεις:{" "}
            <a href="mailto:info@trustia.gr" style={{ color: "var(--color-warning-text)", fontWeight: 700 }}>
              info@trustia.gr
            </a>
          </p>
        </div>
      </div>

      {locale === "en" && (
        <p lang="en" style={{ fontSize: "0.9375rem", color: "var(--color-text-muted)", margin: "0 0 1.5rem" }}>
          This text is available only in Greek for now. Questions? <Link href="/contact" style={{ color: "var(--color-primary-text)" }}>Contact us</Link>.
        </p>
      )}
      <section style={{ lineHeight: 1.8, color: "var(--color-text)", fontSize: "0.9375rem" }}>
        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>1. Υπεύθυνος Επεξεργασίας</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          Trustia.gr · Θεσσαλονίκη, Ελλάδα ·{" "}
          <a href="mailto:info@trustia.gr" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>info@trustia.gr</a>
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>2. Δεδομένα που Συλλέγουμε</h2>
        <ul style={{ marginBottom: "1.5rem", paddingLeft: "1.25rem" }}>
          <li>Ονοματεπώνυμο, email, τηλέφωνο κατά την εγγραφή</li>
          <li>Τοποθεσία (πόλη / περιοχή) για αποτελέσματα αναζήτησης</li>
          <li>Για επαγγελματίες που χρειάζονται άδεια: ο αριθμός της και ποιος την έδωσε. Δημόσια φαίνεται μόνο αν δηλώθηκε και αν την ελέγξαμε</li>
          <li>Αν ανοίξετε τις ειδοποιήσεις στο κινητό: η διεύθυνση της συσκευής στην υπηρεσία ειδοποιήσεων (Google, Apple, Mozilla ή Microsoft). Το μήνυμα περνάει από εκεί κρυπτογραφημένο. Σβήνεται όταν τις κλείσετε ή αποσυνδεθείτε</li>
          <li>Αν ζητήσετε ετήσια υπενθύμιση για service: για ποια υπηρεσία και από πότε. Σβήνεται μόλις την κλείσετε</li>
          <li>Δεδομένα χρήσης (σελίδες που επισκεφθήκατε, αναζητήσεις)</li>
          <li>
            Ιστορικό του λογαριασμού: πότε έγινε η εγγραφή, κάθε κράτηση και η απάντησή της,
            κάθε κριτική, και ποιου επαγγελματία το τηλέφωνο ζητήσατε να δείτε και πότε.
            Το τελευταίο διαγράφεται μετά από 12 μήνες.
          </li>
          <li>Κάθε «ναι» ή «όχι» στα νέα και τις προσφορές, με την ημερομηνία και το κείμενο που είδατε</li>
          <li>Αν διαγράψετε επαγγελματικό λογαριασμό: για 2 χρόνια ένας κωδικός που βγαίνει από το email, όχι το ίδιο το email, ώστε η δωρεάν περίοδος να δίνεται μία φορά</li>
        </ul>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>3. Χρήση Δεδομένων</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          Τα δεδομένα χρησιμοποιούνται αποκλειστικά για τη λειτουργία της πλατφόρμας,
          τη σύνδεση επαγγελματιών–πελατών και (με συγκατάθεση) για ενημερωτικά email.
          Το ιστορικό το βλέπει μόνο η διαχείριση του Trustia.gr, για υποστήριξη και για να
          ζητά κριτική μετά από μια συνεργασία.
        </p>
        <p style={{ marginBottom: "1.5rem" }}>
          Νέα και προσφορές στέλνουμε μόνο αν έχετε πει «ναι», και μόνο για το Trustia.gr:
          δεν δίνουμε το email σας σε άλλες επιχειρήσεις για διαφήμιση. Αλλάζετε γνώμη όποτε
          θέλετε, στα «Email που λαμβάνω» του προφίλ σας.
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>4. Δικαιώματά σας (GDPR)</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          Δικαίωμα πρόσβασης, διόρθωσης, διαγραφής, φορητότητας και εναντίωσης.
          Επικοινωνήστε στο{" "}
          <a href="mailto:info@trustia.gr" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>info@trustia.gr</a>.
        </p>
      </section>

      <div style={{ marginTop: "2.5rem", paddingTop: "1.5rem", borderTop: "1px solid var(--color-border)" }}>
        <Link href="/" style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
          ← Αρχική
        </Link>
      </div>
    </main>
  );
}
