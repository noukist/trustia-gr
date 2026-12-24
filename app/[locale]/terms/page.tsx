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
            {say("Οι όροι δεν είναι ακόμα πλήρεις. Το Trustia είναι demo και τα περισσότερα προφίλ είναι φανταστικά. Επικοινωνήστε μαζί μας στο", "These terms are not complete yet. Trustia is a demo and most profiles are invented. Write to us at")}{" "}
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
          {say("Το Trustia.gr είναι πλατφόρμα σύνδεσης επαγγελματιών και πελατών. Δεν κάνουμε εμείς τη δουλειά, δεν εγγυόμαστε για όποιον την κάνει και δεν είμαστε εργοδότης κανενός επαγγελματία. Η συμφωνία, η πληρωμή και μια πιθανή ζημιά είναι ανάμεσα σε εσάς και τον επαγγελματία.", "Trustia.gr is a platform that connects professionals and customers. We do not do the work ourselves, we do not vouch for whoever does it, and we are not the employer of any professional. The agreement, the payment and any damage are between you and the professional.")}
        </p>

        {/* Who answers for what. Two limits we may not write away: what we say ourselves,
            and what we do once a clear report has reached us. Keep both when you edit. */}
        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("3. Ποιος ευθύνεται για τι", "3. Who is responsible for what")}</h2>
        <ul style={{ listStyle: "disc", margin: "0 0 1.5rem", paddingLeft: "1.25rem", display: "grid", gap: "0.625rem" }}>
          <li>{say("Ο επαγγελματίας ευθύνεται για τη δουλειά του, για τις άδειες που χρειάζεται και για όσα γράφει στο προφίλ του.", "The professional is responsible for their work, for the licences it needs and for what they write in their profile.")}</li>
          <li>{say("Τα προφίλ, τις φωτογραφίες και τις κριτικές τα ανεβάζουν οι χρήστες, και ο καθένας ευθύνεται για τα δικά του. Δεν τα ελέγχουμε πριν δημοσιευτούν και δεν εγγυόμαστε ότι είναι αληθινά.", "Profiles, photos and reviews come from the users who posted them, and those users are responsible for them. We do not check them before they are published and we do not guarantee that they are true.")}</li>
          <li>{say("Εμείς ευθυνόμαστε για όσα λέμε οι ίδιοι. Όταν λάβουμε συγκεκριμένη αναφορά, τη διαβάζουμε και αφαιρούμε ό,τι είναι παράνομο.", "We are responsible for what we say ourselves. When we receive a specific report, we read it and remove whatever is unlawful.")}</li>
          <li>{say("Ο καθένας γράφεται με ένα email. Δεν ελέγχουμε ποιος είναι ούτε τι ξέρει να κάνει, εκτός από την άδεια, όπου το γράφουμε στο προφίλ.", "Anybody can sign up with an email. We do not check who they are or what they can do, except for the licence, where the profile says so.")}</li>
          <li>{say("Αν κινδυνεύει κάποιος, καλέστε πρώτα το 112.", "If anyone is in danger, call 112 first.")}</li>
        </ul>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Οι όροι αυτοί δεν περιορίζουν δικαιώματα που σας δίνει ο νόμος.", "These terms do not limit any right the law gives you.")}{" "}
          <Link href="/reviews-policy" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>
            {say("Πώς λειτουργούν οι κριτικές", "How reviews work")}
          </Link>
        </p>

        {/* Must match the real order: migration 152 (list_score) and lib/new-members.ts */}
        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("4. Με ποια σειρά εμφανίζονται οι επαγγελματίες", "4. The order in which professionals appear")}</h2>
        <p style={{ marginBottom: "0.75rem" }}>
          {say("Στις λίστες προηγούνται όσοι έχουν καλύτερες κριτικές, και μετράει και πόσες είναι. Μικρή ώθηση παίρνει όποιος απαντά γρήγορα, έχει πρόσφατη κριτική από δουλειά, έχει πλήρες προφίλ ή φέρνει πελάτες με το δικό του link. Κάποιες θέσεις τις κρατάμε για νέα μέλη.", "Lists start with those who have better reviews, and how many they have counts too. A small push goes to those who answer quickly, have a recent review from a job, have a complete profile or bring customers through their own link. We keep some places for new members.")}
        </p>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Σε κάποιες αναζητήσεις προηγείται όποιος είναι πιο κοντά, και μπορείτε να διαλέξετε και άλλη σειρά. Σκοπός είναι να βρίσκετε πιο εύκολα όποιον κάνει καλή δουλειά, και οι καινούριοι να έχουν μια ευκαιρία. Καμία θέση δεν πωλείται.", "In some searches whoever is closer comes first, and you can also choose another order. The aim is that you find good work more easily, and that newcomers get a chance. No place is for sale.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("5. Λογαριασμός Χρήστη", "5. Your account")}</h2>
        <p style={{ marginBottom: "1.5rem" }}>
          {say("Είστε υπεύθυνοι για την ασφάλεια του κωδικού σας και για κάθε δραστηριότητα στον λογαριασμό σας.", "You are responsible for keeping your password safe and for everything that happens in your account.")}
        </p>

        <h2 style={{ fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" }}>{say("6. Επικοινωνία", "6. Contact")}</h2>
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
