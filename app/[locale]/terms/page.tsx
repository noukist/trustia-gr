// app/[locale]/terms/page.tsx — Όροι Χρήσης / Terms of Use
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
    locale, path: "/terms",
    title: locale === "en" ? "Terms of Use" : "Όροι Χρήσης",
    description: locale === "en"
      ? "What applies when you look for, book or offer services on Trustia.gr: account, subscriptions, reviews and responsibilities."
      : "Τι ισχύει όταν ψάχνεις, κλείνεις ή προσφέρεις υπηρεσίες στο Trustia.gr: λογαριασμός, συνδρομές, κριτικές και ευθύνες.",
  });
}

export default async function TermsPage({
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
        {say("Όροι Χρήσης", "Terms of Use")}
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
            {say("Το πλήρες κείμενο των Όρων Χρήσης βρίσκεται σε νομική επεξεργασία. Επικοινωνήστε μαζί μας στο", "The full Terms of Use are still going through legal drafting. Write to us at")}{" "}
            <a href="mailto:info@trustia.gr" style={{ color: "var(--color-warning-text)", fontWeight: 700 }}>
              info@trustia.gr
            </a>{" "}
            {say("για οποιαδήποτε ερώτηση.", "with any question.")}
          </p>
        </div>
      </div>

      {/* A plain link: /el/… also remembers the language, which a page change inside the site does not */}
      {locale === "en" && (
        <p style={{ fontSize: "0.9375rem", color: "var(--color-text-muted)", margin: "0 0 1.5rem", lineHeight: 1.6 }}>
          This is a translation, to help you read. If the two differ, the{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/el/terms" hrefLang="el" style={{ color: "var(--color-primary-text)" }}>Greek text</a> applies.
        </p>
      )}
      <section style={{ lineHeight: 1.8, color: "var(--color-text)", fontSize: "0.9375rem" }}>
        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("1. Αποδοχή Όρων", "1. Accepting the terms")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Χρησιμοποιώντας το Trustia.gr αποδέχεστε τους παρόντες Όρους Χρήσης. Αν δεν συμφωνείτε, παρακαλούμε μη χρησιμοποιείτε την υπηρεσία.", "By using Trustia.gr you accept these Terms of Use. If you do not agree, please do not use the service.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("2. Περιγραφή Υπηρεσίας", "2. What the service is")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Το Trustia.gr είναι πλατφόρμα σύνδεσης επαγγελματιών και πελατών. Δεν αναλαμβάνουμε εκτέλεση υπηρεσιών και δεν είμαστε εργοδότης κανενός επαγγελματία.", "Trustia.gr is a platform that connects professionals and customers. We do not carry out any services ourselves, and we are not the employer of any professional.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("3. Λογαριασμός Χρήστη", "3. Your account")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Είστε υπεύθυνοι για την ασφάλεια του κωδικού σας και για κάθε δραστηριότητα στον λογαριασμό σας.", "You are responsible for keeping your password safe and for everything that happens in your account.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("4. Κριτικές", "4. Reviews")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Τις κριτικές τις γράφουν οι χρήστες και κάθε χρήστης ευθύνεται για τη δική του. Το Trustia.gr δεν ελέγχει αν το περιεχόμενό τους είναι αληθές και δεν μεσολαβεί σε διαφωνίες μεταξύ πελάτη και επαγγελματία. Ο επαγγελματίας μπορεί να απαντήσει δημόσια. Για ψευδές ή παράνομο περιεχόμενο υπάρχει η «Αναφορά» κάτω από κάθε κριτική, και τη βλέπει άνθρωπος.", "Reviews are written by users, and each user is responsible for their own. Trustia.gr does not check whether their content is true and does not mediate in disagreements between a customer and a professional. The professional can answer in public. For false or illegal content there is \"Report\" under each review, and a person looks at it.")}{" "}
          <Link href="/reviews-policy" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Πώς λειτουργούν οι κριτικές", "How reviews work")}</Link>
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("5. Επικοινωνία", "5. Contact")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Για ερωτήσεις σχετικά με τους Όρους Χρήσης:", "For questions about the Terms of Use:")}{" "}
          <a href="mailto:info@trustia.gr" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>
            info@trustia.gr
          </a>
        </p>
      </section>

      <div style={{ marginTop: "2.5rem", paddingTop: "1.5rem", borderTop: "1px solid var(--color-border)" }}>
        <Link
          href="/"
          style={{
            color:          "var(--color-primary-text)",
            fontWeight:     600,
            fontSize:       "0.9rem",
            textDecoration: "none",
          }}
        >
          {say("← Αρχική", "← Home")}
        </Link>
      </div>
    </div>
  );
}
