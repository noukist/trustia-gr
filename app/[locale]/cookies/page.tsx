// app/[locale]/cookies/page.tsx — Πολιτική Cookies / Cookie Policy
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
    locale, path: "/cookies", greekOnly: true,
    title: locale === "en" ? "Cookie Policy" : "Πολιτική Cookies",
    description: locale === "en"
      ? "Which cookies Trustia.gr uses, what each one does and how to delete them."
      : "Ποια cookies χρησιμοποιεί το Trustia.gr, τι κάνει το καθένα και πώς τα διαγράφεις.",
  });
}

// What the site really stores. A new cookie, or a new reason for one, needs a
// line here. Nothing below needs consent: all of it is for things the visitor
// asked for. Statistics or advertising would need a question first.
const STORED: { name: string; el: string; en: string; untilEl: string; untilEn: string }[] = [
  { name: "sb-…", el: "Σε κρατά συνδεδεμένο στον λογαριασμό σου. Χωρίς αυτό δεν γίνεται σύνδεση.", en: "Keeps you signed in to your account. Signing in does not work without it.", untilEl: "Μέχρι να αποσυνδεθείς", untilEn: "Until you sign out" },
  { name: "trustia_next", el: "Θυμάται σε ποια σελίδα ήσουν όταν πάτησες «Σύνδεση με Google», για να σε γυρίσει εκεί.", en: "Remembers the page you were on when you chose to sign in with Google, to bring you back there.", untilEl: "10 λεπτά", untilEn: "10 minutes" },
  { name: "NEXT_LOCALE", el: "Θυμάται αν διάλεξες ελληνικά ή αγγλικά.", en: "Remembers whether you chose Greek or English.", untilEl: "Μέχρι να κλείσεις τον browser", untilEn: "Until you close the browser" },
  { name: "trustia_registration", el: "Κρατά τις απαντήσεις σου στην εγγραφή επαγγελματία, για να μην τις ξαναγράψεις μετά τη σύνδεση.", en: "Keeps your answers in the professional registration, so that you do not write them again after signing in.", untilEl: "1 μέρα, ή μέχρι να τελειώσεις την εγγραφή ή να αποσυνδεθείς", untilEn: "1 day, or until you finish the registration or sign out" },
  { name: "theme", el: "Θυμάται αν διάλεξες φωτεινή ή σκούρα εμφάνιση. Μπαίνει μόνο αν την αλλάξεις.", en: "Remembers whether you chose the light or the dark look. Set only if you change it.", untilEl: "1 χρόνος", untilEn: "1 year" },
];

export default async function CookiesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const en  = locale === "en";
  const say = (greek: string, english: string) => (en ? english : greek);
  const h2  = { fontWeight: 700, fontSize: "1.125rem", margin: "0 0 0.75rem" };

  return (
    <div lang="el" style={{ maxWidth: "760px", margin: "0 auto", padding: "4rem 1.5rem" }}>
      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
        {say("Νομικά", "Legal")}
      </p>
      <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)", fontWeight: 800, color: "var(--color-text)", margin: "0 0 1rem" }}>
        {say("Πολιτική Cookies", "Cookie Policy")}
      </h1>
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", marginBottom: "2.5rem" }}>
        {say("Τελευταία ενημέρωση: Δεκέμβριος 2026", "Last updated: December 2026")}
      </p>

      <section style={{ lineHeight: 1.8, color: "var(--color-text)", fontSize: "0.9375rem" }}>
        <p style={{ margin: "0 0 2rem", fontSize: "1.0625rem" }}>
          {say(
            "Χρησιμοποιούμε μόνο όσα cookies χρειάζονται για να δουλεύει το site. Δεν έχουμε cookies στατιστικών ή διαφήμισης.",
            "We use only the cookies the site needs to work. We have no statistics or advertising cookies.",
          )}
        </p>

        <h2 style={h2}>{say("Τι αποθηκεύουμε", "What we store")}</h2>
        <dl style={{ margin: "0 0 2rem" }}>
          {STORED.map((c) => (
            <div key={c.name} style={{ padding: "0.875rem 0", borderTop: "1px solid var(--color-border)" }}>
              <dt style={{ fontFamily: "monospace", fontWeight: 700 }}>{c.name}</dt>
              <dd style={{ margin: 0 }}>
                {say(c.el, c.en)}{" "}
                <span style={{ color: "var(--color-text-muted)" }}>{say("Διάρκεια", "Kept")}: {say(c.untilEl, c.untilEn)}.</span>
              </dd>
            </div>
          ))}
        </dl>
        <p style={{ marginBottom: "2rem" }}>
          {say(
            "Ο browser θυμάται επίσης, χωρίς να μας το στέλνει, αν έκλεισες μια ανακοίνωση, αν είδες την πόρτα της αρχικής σελίδας και αν είπες «όχι τώρα» στις ειδοποιήσεις.",
            "Your browser also remembers, without sending it to us, whether you closed an announcement, saw the door of the home page, or said \"not now\" to notifications.",
          )}
        </p>

        <h2 style={h2}>{say("Πώς τα σβήνεις", "How to delete them")}</h2>
        <p style={{ marginBottom: "2rem" }}>
          {say(
            "Από τις ρυθμίσεις του browser σου, όποτε θέλεις. Θα χρειαστεί να συνδεθείς ξανά και να διαλέξεις πάλι γλώσσα και εμφάνιση.",
            "In the settings of your browser, at any time. You will need to sign in again and choose your language and look again.",
          )}
        </p>

        <p style={{ margin: 0 }}>
          {say("Έχεις απορία;", "Any questions?")}{" "}
          <Link href="/contact" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Γράψε μας", "Contact us")}</Link>.
        </p>
      </section>

      <div style={{ marginTop: "2.5rem", paddingTop: "1.5rem", borderTop: "1px solid var(--color-border)" }}>
        <Link href="/" style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
          ← {say("Αρχική", "Home")}
        </Link>
      </div>
    </div>
  );
}
