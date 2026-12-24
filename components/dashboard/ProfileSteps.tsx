// =============================================================
// components/dashboard/ProfileSteps.tsx
// =============================================================
// Dashboard overview: what the profile still needs, one thing at a time,
// and then the first reviews. Every step leads to the place where it is
// done, and says what the customer gains from it.
//
// No percentage, no badge and no deadline: the profile is public without
// these, and the card says so. The steps come from the data itself, so
// nobody ticks anything.
//
// Server Component. The counts read only what the owner may read anyway.
// =============================================================

import { Check, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import Button from "@/components/ui/Button";
import { licenceRule } from "@/lib/licences";
import { createClient } from "@/lib/supabase/server";
import type { Say } from "@/lib/say";

/** From here up the totals of the one-tap questions show (migration 085) */
const FIRST_REVIEWS = 3;

interface Props {
  pro: {
    id: string; avatar_url: string | null; bio: string | null; price_text: string | null; category_ids: string[];
    booking_mode: "contact" | "date" | "full"; profile_complete: boolean; status: string; review_count: number;
  };
  en: boolean;
}

interface Step { id: string; done: boolean; title: string; short: string; why: string; go: string; href: string }

export default async function ProfileSteps({ pro, en }: Props) {
  const say: Say = (greek, english) => (en ? english : greek);
  const supabase = await createClient();
  const count = (table: string) => supabase.from(table).select("id", { count: "exact", head: true }).eq("professional_id", pro.id);
  const needLicence = pro.category_ids.filter((id) => licenceRule(id));

  const [work, services, priced, hours, licence] = await Promise.all([
    count("portfolio_photos").is("deleted_at", null),
    count("professional_services").eq("active", true),
    count("professional_services").eq("active", true).gt("price", 0), // 0 = no price written
    count("availability_slots").eq("is_blocked", false),
    needLicence.length > 0 ? supabase.from("professional_licences").select("professional_id", { count: "exact", head: true }).eq("professional_id", pro.id).in("category_id", needLicence) : null,
  ]);
  // A step we could not check is left out: better silent than asking for something that is there
  const has = (result: { count: number | null; error: unknown }) => (result.error ? null : (result.count ?? 0) > 0);
  const full = pro.booking_mode === "full";
  const profile = "/dashboard?tab=profile";

  const steps: Step[] = [
    full && has(hours) !== null && { id: "hours", done: has(hours)!, href: "/dashboard?tab=availability",
      title: say("Βάλε τις ώρες που δουλεύεις", "Set your working hours"), short: say("ώρες", "hours"),
      why: say("Χωρίς ώρες, κανείς δεν μπορεί να κλείσει ραντεβού.", "Without hours nobody can book an appointment."), go: say("Βάλε ώρες", "Set hours") },
    full && has(services) !== null && { id: "services", done: has(services)!, href: profile,
      title: say("Γράψε τις υπηρεσίες σου", "List your services"), short: say("υπηρεσίες", "services"),
      why: say("Ο πελάτης διαλέγει από αυτές όταν κλείνει ώρα.", "The customer picks from them when booking a time."), go: say("Πρόσθεσε υπηρεσίες", "Add services") },
    { id: "photo", done: !!pro.avatar_url, href: profile,
      title: say("Βάλε μια φωτογραφία σου", "Add a photo of yourself"), short: say("φωτογραφία", "photo"),
      why: say("Ο πελάτης θέλει να ξέρει ποιος θα χτυπήσει την πόρτα του.", "The customer wants to know who will be at their door."), go: say("Βάλε φωτογραφία", "Add a photo") },
    { id: "bio", done: (pro.bio ?? "").trim().length > 5, href: profile,
      title: say("Γράψε δυο λόγια για τη δουλειά σου", "Write a few words about your work"), short: say("περιγραφή", "description"),
      why: say("Τι αναλαμβάνεις και πόσα χρόνια το κάνεις. Δύο προτάσεις φτάνουν.", "What you take on and for how many years. Two sentences are enough."), go: say("Γράψε", "Write") },
    has(priced) !== null && { id: "price", done: !!pro.price_text || has(priced)!, href: profile,
      title: say("Γράψε από πόσο ξεκινάς", "Say what your prices start from"), short: say("τιμή", "price"),
      why: say("Έτσι σε παίρνουν όσοι ξέρουν ήδη περίπου το κόστος.", "Then the people who call you already know roughly what it costs."), go: say("Γράψε τιμή", "Add a price") },
    has(work) !== null && { id: "work", done: has(work)!, href: profile,
      title: say("Δείξε μια δουλειά σου", "Show one of your jobs"), short: say("δουλειά σου", "a job of yours"),
      why: say("Μία φωτογραφία από δουλειά που τελείωσες. Το πριν και μετά είναι ακόμα καλύτερο.", "One photo of a finished job. Before and after is even better."), go: say("Ανέβασε φωτογραφία", "Upload a photo") },
    licence && has(licence) !== null && { id: "licence", done: (licence.count ?? 0) >= needLicence.length, href: profile,
      title: say("Δήλωσε την άδειά σου", "Declare your licence"), short: say("άδεια", "licence"),
      why: say("Το επάγγελμά σου θέλει άδεια. Στο προφίλ φαίνεται ότι τη δήλωσες, όχι ο αριθμός της.", "Your trade needs a licence. The profile shows that you declared it, not its number."), go: say("Δήλωσε άδεια", "Declare it") },
    { id: "reviews", done: pro.review_count >= FIRST_REVIEWS, href: "/dashboard?tab=reviews",
      title: pro.review_count === 0 ? say("Ζήτησε την πρώτη σου κριτική", "Ask for your first review")
        : say(`Έχεις ${pro.review_count} από τις ${FIRST_REVIEWS} πρώτες κριτικές`, `You have ${pro.review_count} of your first ${FIRST_REVIEWS} reviews`),
      short: say("πρώτες κριτικές", "first reviews"),
      why: say("Στείλε ένα link σε όσους δούλεψες τελευταία μαζί τους, σε όλους και όχι μόνο στους ευχαριστημένους.", "Send a link to the people you worked for lately, to all of them and not only the happy ones."),
      go: say("Στείλε link", "Send a link") },
  ].filter((s): s is Step => !!s);

  const done = steps.filter((s) => s.done), left = steps.filter((s) => !s.done), next = left[0];

  return (
    <section aria-label={say("Το προφίλ σου", "Your profile")} style={{ padding: "1.5rem", border: "1.5px solid var(--color-border)", borderRadius: "14px", backgroundColor: "var(--color-bg-elevated, #fff)", color: "var(--color-text)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "0.25rem 1rem", marginBottom: "0.75rem" }}>
        <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700 }}>{say("Το προφίλ σου", "Your profile")}</h3>
        <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{say(`${done.length} από ${steps.length} έτοιμα`, `${done.length} of ${steps.length} ready`)}</span>
      </div>
      {/* One mark per step; the text above says the same */}
      <div aria-hidden="true" style={{ display: "flex", gap: "4px", marginBottom: "1.125rem" }}>
        {steps.map((s, i) => <span key={s.id} style={{ flex: 1, height: "6px", borderRadius: "99px", backgroundColor: i < done.length ? "var(--color-primary)" : "var(--color-border)" }} />)}
      </div>

      {next ? (
        <>
          <p style={{ margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 700 }}>{next.title}</p>
          <p style={{ margin: "0 0 0.875rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>{next.why}</p>
          <Button href={next.href}>{next.go}</Button>
          {left.length > 1 && (
            <ul style={{ listStyle: "none", margin: "1.125rem 0 0", padding: "0.375rem 0 0", borderTop: "1px solid var(--color-border)" }}>
              {left.slice(1).map((s) => (
                <li key={s.id}>
                  <Link href={s.href} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", minHeight: "44px", fontSize: "0.875rem", color: "var(--color-text)", textDecoration: "none" }}>
                    {s.title}<ChevronRight size={16} aria-hidden="true" style={{ flexShrink: 0, color: "var(--color-text-muted)" }} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 600 }}>{say("Όλα έτοιμα. Δεν χρειάζεται τίποτα άλλο.", "All ready. Nothing else is needed.")}</p>
      )}

      {next && done.length > 0 && (
        <p style={{ display: "flex", alignItems: "flex-start", gap: "0.375rem", margin: "0.875rem 0 0", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
          <Check size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px", color: "var(--color-primary)" }} />
          <span>{say("Έτοιμα", "Ready")}: {done.map((s) => s.short).join(", ")}</span>
        </p>
      )}
      {next && pro.profile_complete && pro.status === "active" && (
        <p style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
          {say("Το προφίλ σου φαίνεται ήδη στις αναζητήσεις. Κάνε τα υπόλοιπα όποτε θέλεις.", "Your profile already shows in searches. Do the rest whenever you like.")}
        </p>
      )}
    </section>
  );
}
