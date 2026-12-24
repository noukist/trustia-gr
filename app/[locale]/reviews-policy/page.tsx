// =============================================================
// app/[locale]/reviews-policy/page.tsx
// =============================================================
// How reviews work, in plain words. Every sentence here must be true in
// the database (migrations 022, 031, 036, 085, 086, 105, 140, 181): change both together.
// =============================================================

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";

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

  // Four numbers that the admin can change
  const { data: numbers } = await (await createClient()).from("platform_settings").select("key, value").in("key", ["first_review_links", "first_reviews_until", "review_edit_days", "review_change_months"]);
  const number = (key: string, otherwise: number) => Number(numbers?.find((n) => n.key === key)?.value ?? otherwise);
  const links = number("first_review_links", 5), until = number("first_reviews_until", 10), days = Math.max(number("review_edit_days", 30), 1), months = Math.max(number("review_change_months", 6), 1);

  const parts: { title: string; lines: string[] }[] = [
    {
      title: say("Ποιος ευθύνεται για όσα γράφονται", "Who answers for what is written"),
      lines: [
        say("Τις κριτικές τις γράφουν οι χρήστες, και ο καθένας ευθύνεται για τη δική του. Το Trustia δεν ελέγχει αν όσα γράφουν είναι αλήθεια.", "Users write the reviews, and each is responsible for their own. Trustia does not check whether what they write is true."),
        say("Το Trustia δεν κρίνει ποιος έχει δίκιο. Δεν ήμασταν στη δουλειά, και δεν μπαίνουμε στη μέση.", "Trustia does not judge who is right. We were not there when the job was done, and we do not step in between."),
        say("Αν διαφωνείς με μια κριτική, απαντάς δημόσια. Όσοι διαβάζουν κρίνουν μόνοι τους.", "If you disagree with a review, you answer in public. Readers judge for themselves."),
        say("Αν κάτι είναι ψεύτικο ή παράνομο, πάτα «Αναφορά». Το κοιτάζει άνθρωπος.", "If something is fake or illegal, press \"Report\". A person looks into it."),
      ],
    },
    {
      title: say("Τι σημαίνει κάθε κριτική", "What each review means"),
      lines: [
        say("Επαληθευμένη: κλείστηκε ραντεβού στο Trustia, ο επαγγελματίας το δέχτηκε και η ώρα του πέρασε. Μετράει διπλά.", "Verified: there was an appointment on Trustia, the professional accepted it and its time has passed. It counts double."),
        say("Προσκεκλημένη: υπάρχει μόνο σε παλιότερες κριτικές, με σύνδεσμο του επαγγελματία. Μετράει μία φορά.", "Invited: only on older reviews, through a link from the professional. It counts once."),
        ...(links > 0 ? [
          say(`Από τους πρώτους πελάτες: ένας καινούριος επαγγελματίας ζητάει έως ${links} κριτικές από πελάτες που είχε πριν το Trustia. Κάθε σύνδεσμος ανοίγει μόνο με το email εκείνου του πελάτη, και δηλώνουν και οι δύο ότι δεν δόθηκε τίποτα για την κριτική. Τη δουλειά δεν την ελέγξαμε.`, `From the first customers: a new professional asks up to ${links} customers they had before Trustia. Each link opens only with that customer's email, and both state that nothing was given for the review. We did not check the job.`),
          until > 0
            ? say(`Μετράνε μία φορά, μέχρι να μαζευτούν ${until} κριτικές από ραντεβού και τηλέφωνα. Μετά φαίνονται ακόμα, αλλά δεν αλλάζουν τα αστέρια.`, `They count once, until there are ${until} reviews from appointments and phone calls. After that they still show, but no longer change the stars.`)
            : say("Αυτές οι πρώτες κριτικές φαίνονται, αλλά δεν αλλάζουν τα αστέρια.", "These first reviews show, but do not change the stars."),
        ] : []),
        say("Είδε το τηλέφωνο στο Trustia: ξέρουμε μόνο ότι ο χρήστης άνοιξε το τηλέφωνο του επαγγελματία εδώ, όχι αν έγινε δουλειά. Μετράει μία φορά.", "Saw the phone number on Trustia: we only know that the user opened the professional's number here, not whether there was a job. It counts once."),
      ],
    },
    {
      title: say("Οι ερωτήσεις με ένα πάτημα", "The one-tap questions"),
      lines: [
        say("Ήταν στην ώρα, κράτησε την τιμή, άφησε καθαρό τον χώρο, θα καλούσες ξανά: απαντάς όποια θέλεις, ή καμία.", "On time, kept the price, left the place clean, would you call again: answer any of them, or none."),
        say("Ρωτάμε μόνο σε επαληθευμένη κριτική.", "We ask only in a verified review."),
        say("Στο προφίλ φαίνονται όλα τα σύνολα, καλά και κακά, από 3 απαντήσεις και πάνω. Στη λίστα με τα αποτελέσματα φαίνεται μόνο το πιο δυνατό, αν είπαν «ναι» τουλάχιστον 8 στους 10.", "The profile shows every total, good or bad, from 3 answers up. The list of results shows only the strongest one, if at least 8 out of 10 said yes."),
        say("Δεν δείχνουμε σε κανέναν τι απάντησες εσύ. Οι απαντήσεις δεν αλλάζουν τη βαθμολογία με τα αστέρια.", "We show nobody what you answered. The answers do not change the star rating."),
      ],
    },
    {
      title: say("Τι δεν μπορεί να κάνει ένας επαγγελματίας", "What a professional cannot do"),
      lines: [
        say("Να σβήσει, να κρύψει ή να αλλάξει μια κριτική.", "Delete, hide or change a review."),
        say("Να γράψει κριτική στο δικό του προφίλ.", "Review their own profile."),
        say("Να σε εμποδίσει να γράψεις. Μετά από κάθε ραντεβού σε καλούμε εμείς να αφήσεις κριτική, και φτάνει το δικό σου «ναι, έγινε».", "Stop you from writing. After every appointment we invite you ourselves to leave a review, and your own \"yes, it was done\" is enough."),
        say("Να πληρώσει το Trustia για καλύτερη βαθμολογία. Δεν πουλάμε αστέρια.", "Pay Trustia for a better rating. We do not sell stars."),
      ],
    },
    {
      title: say("Τι μπορεί να κάνει", "What they can do"),
      lines: [
        say("Να απαντήσει δημόσια, μία απάντηση κάτω από κάθε κριτική.", "Answer in public, one answer under each review."),
        say("Να βάλει μία κριτική πρώτη στο προφίλ του. Γράφει «Την ξεχώρισε ο επαγγελματίας», και οι άλλες φαίνονται όλες από κάτω.", "Show one review first on their profile. It says \"Picked by the professional\", and all the others show below it."),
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
        say("Κριτική γράφεις αφού ανοίξεις εδώ το τηλέφωνο του επαγγελματία, ή αφού περάσει ένα ραντεβού που δέχτηκε. Ένας σύνδεσμος ή ένα QR δεν αρκεί. Μόνη εξαίρεση είναι οι πρώτοι πελάτες.", "You can write a review after opening the professional's phone number here, or once an appointment that they accepted has passed. A link or a QR code is not enough. The only exception is the first customers."),
        say("Επαγγελματίας της ίδιας δουλειάς γράφει μόνο μετά από ραντεβού.", "A professional in the same trade can write only after an appointment."),
        say("Κάθε άνθρωπος γράφει μία κριτική για κάθε επαγγελματία. Οι παραλλαγές του ίδιου email, π.χ. με «+», είναι ο ίδιος άνθρωπος.", "Each person writes one review of each professional. Variants of the same email, for example with \"+\", are the same person."),
        say(`Για ${days} μέρες διορθώνεις την κριτική σου, όσες φορές θέλεις. Μετά την αλλάζεις μία φορά κάθε ${months} μήνες. Δίπλα γράφει «διορθώθηκε» με την ημερομηνία.`, `For ${days} days you can correct your review as often as you like. After that you can change it once every ${months} months. It then says "corrected" with the date.`),
        say(`Τη σβήνεις όποτε θέλεις. Νέα γράφεις μετά από ${months} μήνες.`, `You can delete it whenever you like. You can write a new one after ${months} months.`),
        say("Δίπλα της φαίνεται το μικρό σου όνομα και ένα αρχικό, π.χ. «Μαρία Π.». Ποτέ ολόκληρο το επίθετο.", "Next to it people see your first name and an initial, for example \"Maria P.\". Never your full surname."),
        say("Αν άνοιξες ένα τηλέφωνο, σου γράφουμε μία φορά, λίγες μέρες μετά, ότι μπορείς να αφήσεις κριτική. Δεν ρωτάμε αν έγινε δουλειά.", "If you opened a phone number, we write to you once, a few days later, that you can leave a review. We do not ask whether there was a job."),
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
