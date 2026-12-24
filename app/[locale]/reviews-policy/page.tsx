// =============================================================
// app/[locale]/reviews-policy/page.tsx
// =============================================================
// How reviews work, in plain words. Every sentence here must be true in
// the database (migrations 022, 031, 036, 085, 086): change both together.
// =============================================================

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";

type PageParams = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const words = locale === "en"
    ? { title: "How reviews work", description: "Who can write a review on Trustia, what the badges mean and what a professional cannot do." }
    : { title: "Πώς λειτουργούν οι κριτικές", description: "Ποιος γράφει κριτική στο Trustia, τι σημαίνουν τα σήματα και τι δεν μπορεί να κάνει ένας επαγγελματίας." };
  return pageMetadata({ locale, path: "/reviews-policy", ...words });
}

export default async function ReviewsPolicyPage({ params }: { params: PageParams }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);

  const parts: { title: string; lines: string[] }[] = [
    {
      title: say("Τι σημαίνει κάθε κριτική", "What each review means"),
      lines: [
        say("Επαληθευμένη: το ραντεβού κλείστηκε στο Trustia, και ο πελάτης ή ο επαγγελματίας μάς είπε ότι η δουλειά έγινε. Μετράει διπλά.", "Verified: the appointment was booked on Trustia, and the customer or the professional told us that the job was done. It counts double."),
        say("Με πρόσκληση: ο επαγγελματίας ζήτησε τη γνώμη του πελάτη, συνήθως για δουλειά που έκλεισε με τηλέφωνο. Μετράει μία φορά. Τον πελάτη τον διάλεξε ο επαγγελματίας, γι' αυτό το γράφουμε.", "By invitation: the professional asked the customer, usually for a job agreed by phone. It counts once. They chose whom to ask, which is why we say so."),
        say("Χωρίς σήμα: τη γράφει κάποιος με λογαριασμό, χωρίς να ξέρουμε αν έγινε δουλειά. Μετράει μισή.", "No badge: written by someone with an account, without us knowing if there was a job. It counts half."),
      ],
    },
    {
      title: say("Οι ερωτήσεις με ένα πάτημα", "The one-tap questions"),
      lines: [
        say("Ήταν στην ώρα, κράτησε την τιμή, άφησε καθαρό τον χώρο, θα καλούσες ξανά: απαντάς όποια θέλεις, ή καμία.", "On time, kept the price, left the place clean, would you call again: answer any of them, or none."),
        say("Ρωτάμε μόνο όταν ξέρουμε ότι έγινε δουλειά, δηλαδή σε επαληθευμένη κριτική ή με πρόσκληση.", "We ask only when we know that there was a job, that is in a verified or invited review."),
        say("Στο προφίλ φαίνονται όλα τα σύνολα, καλά και κακά, από 3 απαντήσεις και πάνω. Στη λίστα με τα αποτελέσματα φαίνεται μόνο το πιο δυνατό, αν είπαν «ναι» τουλάχιστον 8 στους 10.", "The profile shows every total, good or bad, from 3 answers up. The list of results shows only the strongest one, if at least 8 out of 10 said yes."),
        say("Δεν δείχνουμε σε κανέναν τι απάντησες εσύ. Οι απαντήσεις δεν αλλάζουν τη βαθμολογία με τα αστέρια.", "We show nobody what you answered. The answers do not change the star rating."),
      ],
    },
    {
      title: say("Τι δεν μπορεί να κάνει ένας επαγγελματίας", "What a professional cannot do"),
      lines: [
        say("Να σβήσει, να κρύψει ή να αλλάξει μια κριτική.", "Delete, hide or change a review."),
        say("Να γράψει κριτική στο δικό του προφίλ.", "Review their own profile."),
        say("Να μας εμποδίσει να σε ρωτήσουμε. Μετά από κάθε ραντεβού ρωτάμε εμείς τον πελάτη, και φτάνει το δικό του «ναι, έγινε».", "Stop us from asking you. After every appointment we ask the customer ourselves, and their own \"yes, it was done\" is enough."),
        say("Να πληρώσει για καλύτερη βαθμολογία.", "Pay for a better rating."),
      ],
    },
    {
      title: say("Τι μπορεί να κάνει", "What they can do"),
      lines: [
        say("Να απαντήσει δημόσια, μία απάντηση κάτω από κάθε κριτική.", "Answer in public, one answer under each review."),
        say("Να αναφέρει μια κριτική, όπως κάθε χρήστης. Την κοιτάζει άνθρωπος, και μέχρι τότε η κριτική μένει στη θέση της.", "Report a review, as any user can. A person looks into it, and until then the review stays where it is."),
      ],
    },
    {
      title: say("Πότε κατεβαίνει μια κριτική", "When a review is taken down"),
      lines: [
        say("Μόνο για έναν από αυτούς τους λόγους: η δουλειά δεν έγινε ποτέ, το κείμενο προσβάλλει, δείχνει προσωπικά στοιχεία, ή είναι διαφήμιση.", "Only for one of these reasons: the job never took place, the wording is insulting, it shows personal details, or it is advertising."),
        say("Το ότι είναι κακή δεν είναι λόγος.", "Being a bad review is not a reason."),
        say("Όποιος την έγραψε μαθαίνει τον λόγο και μπορεί να μας γράψει αν διαφωνεί. Αν κάναμε λάθος, την ξαναβάζουμε.", "The person who wrote it is told the reason, and can write to us if they disagree. If we were wrong, we put it back."),
      ],
    },
    {
      title: say("Τι ισχύει για σένα", "What applies to you"),
      lines: [
        say("Γράφεις μία κριτική για κάθε επαγγελματία, και την αλλάζεις όποτε θέλεις.", "You write one review per professional, and you can change it whenever you like."),
        say("Δίπλα της φαίνεται το μικρό σου όνομα και ένα αρχικό, π.χ. «Μαρία Π.». Ποτέ ολόκληρο το επίθετο.", "Next to it people see your first name and an initial, for example \"Maria P.\". Never your full surname."),
        say("Κάθε πρόσκληση ισχύει για έναν πελάτη και για 30 μέρες.", "Each invitation is for one customer and lasts 30 days."),
      ],
    },
  ];

  return (
    <article style={{ maxWidth: "680px", margin: "0 auto", padding: "2.5rem 1.25rem 4rem", color: "var(--color-text)" }}>
      <h1 style={{ fontSize: "clamp(1.625rem, 5vw, 2.25rem)", fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.2, margin: "0 0 0.75rem" }}>{say("Πώς λειτουργούν οι κριτικές", "How reviews work")}</h1>
      <p style={{ fontSize: "1.0625rem", lineHeight: 1.65, color: "var(--color-text-muted)", margin: 0 }}>
        {say("Μια κριτική βοηθάει μόνο αν είναι αληθινή. Αυτοί είναι οι κανόνες μας, και τους τηρεί το ίδιο το σύστημα.", "A review only helps if it is genuine. These are our rules, and the system itself keeps them.")}
      </p>
      {parts.map((part) => (
        <section key={part.title}>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, margin: "2rem 0 0.75rem" }}>{part.title}</h2>
          <ul style={{ margin: 0, paddingLeft: "1.25rem", listStyle: "disc", display: "flex", flexDirection: "column", gap: "0.625rem", lineHeight: 1.65 }}>
            {part.lines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </section>
      ))}
      <p style={{ marginTop: "2rem", lineHeight: 1.65, color: "var(--color-text-muted)" }}>
        {say("Όσο το Trustia είναι demo, τα περισσότερα προφίλ και οι κριτικές τους είναι φανταστικά.", "While Trustia is a demo, most profiles and their reviews are made up.")}
      </p>
    </article>
  );
}
