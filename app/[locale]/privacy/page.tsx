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
        {say("Τελευταία ενημέρωση: Μάιος 2026", "Last updated: May 2026")}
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
          <li>{say("Τοποθεσία (πόλη / περιοχή) για αποτελέσματα αναζήτησης", "Location (city / area) for search results")}</li>
          <li>{say("Για επαγγελματίες που χρειάζονται άδεια: ο αριθμός της και ποιος την έδωσε. Δημόσια φαίνεται μόνο αν δηλώθηκε και αν την ελέγξαμε", "For professionals who need a licence: its number and who issued it. The public only sees whether it was declared and whether we checked it")}</li>
          <li>{say("Αν ανοίξετε τις ειδοποιήσεις στο κινητό: η διεύθυνση της συσκευής στην υπηρεσία ειδοποιήσεων (Google, Apple, Mozilla ή Microsoft). Το μήνυμα περνάει από εκεί κρυπτογραφημένο. Σβήνεται όταν τις κλείσετε ή αποσυνδεθείτε", "If you turn on notifications on your phone: the address of your device at the notification service (Google, Apple, Mozilla or Microsoft). Messages pass through it encrypted. The address is deleted when you turn notifications off or sign out")}</li>
          <li>{say("Δεδομένα χρήσης (σελίδες που επισκεφθήκατε, αναζητήσεις)", "Usage data (pages you visited, searches)")}</li>
        </ul>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("3. Χρήση Δεδομένων", "3. How we use it")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Τα δεδομένα χρησιμοποιούνται αποκλειστικά για τη λειτουργία της πλατφόρμας, τη σύνδεση επαγγελματιών–πελατών και (με συγκατάθεση) για ενημερωτικά email.", "We use the data only to run the platform, to connect professionals and customers and, with your consent, to send you news by email.")}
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
