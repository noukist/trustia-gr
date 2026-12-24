// =============================================================
// app/[locale]/bookings/[id]/page.tsx
// =============================================================
// The page of ONE booking, for the customer and for the professional.
// Every notification and email about it opens here. It answers, in this
// order: what happened, whose turn it is and until when, what can I do.
//
// WHO MAY SEE IT
//   Only the two sides (row level security, plus the check below).
//   Signed out: to the login page, and from there back here.
//
// The rules are in the database (migration 031); the buttons are in
// components/booking/BookingActions.tsx.
// =============================================================

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { CalendarPlus, Check, ChevronLeft, Clock, Mail, MapPin, Phone, RotateCcw, User } from "lucide-react";
import { Link } from "@/i18n/navigation";
import CategoryLabel from "@/components/ui/CategoryLabel";
import DemoLabel from "@/components/ui/DemoLabel";
import { IconText, ModeLabel } from "@/components/ui/ServiceIcons";
import ShareBox from "@/components/qr/ShareBox";
import BookingActions from "@/components/booking/BookingActions";
import BookingPhone from "@/components/booking/BookingPhone";
import CustomerGuard from "@/components/booking/CustomerGuard";
import BookingPhotos from "@/components/booking/BookingPhotos";
import { PushInvite } from "@/components/push/PushSwitch";
import RefreshWhileWaiting from "@/components/booking/RefreshWhileWaiting";
import ReviewButton from "@/components/booking/ReviewButton";
import ServiceReminder from "@/components/booking/ServiceReminder";
import Button from "@/components/ui/Button";
import CustomerFact, { type Fact } from "@/components/booking/CustomerFact";
import SimilarProfessionals from "@/components/booking/SimilarProfessionals";
import { jobPlaceLine } from "@/lib/job-place";
import { createClient } from "@/lib/supabase/server";
import { bookingWay, findCategory, type BookingWay } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import { REVIEW_REASONS, type ReviewReason } from "@/lib/review-reasons";
import { SITE_IS_DEMO, isDemoProfessional } from "@/lib/demo";
import {
  STATUS_STYLE, canReview, canSayHappened, dayLabel, greekTime, hasStarted, isForgotten, momentLabel, reasonLabel, statusLabel, declineReply,
  type BookingSide, type Proposal,
  arrivalEnd, arrivalOver, hourText, priceText, totalText,
} from "@/lib/bookings";
import { SEASONS } from "@/lib/reminders";
import type { Say } from "@/lib/say";
import { formatter } from "@/lib/format";

type PageParams = Promise<{ locale: string; id: string }>;

interface Booking extends Proposal {
  booking_mode: string;
  id: string; customer_id: string; professional_id: string; category_id: string | null; status: string; cancelled_by: string | null;
  booking_date: string; start_time: string | null; end_time: string | null; arrival_minutes: number | null;
  description: string | null; address: string | null; area_id: string | null;
  customer_name: string | null; customer_phone: string | null; customer_email: string | null;
  decline_reason: string | null; cancel_reason: string | null;
  services: { name: string; duration: number; price: number | null }[] | null; total_price: number | null;
  created_at: string; response_deadline: string | null; repeat_of: string | null;
  customer_happened: boolean | null; professional_happened: boolean | null;
  professionals: { user_id: string | null; first_name: string; last_name: string; slug: string | null; category_id: string; category_ids?: string[]; booking_mode?: BookingWay } | null;
}

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === "en" ? "Your appointment" : "Το ραντεβού σου", robots: { index: false } };
}

/** The headline and the one sentence under it */
function story(b: Booking, side: BookingSide, other: string, ask: boolean, reviewed: boolean, say: Say, en: boolean): [string, string] {
  const customer = side === "customer";
  const until    = b.response_deadline ? momentLabel(b.response_deadline, en) : "";
  switch (b.status) {
    case "pending": if (b.proposed_by === "professional") return customer
      ? [say("Μπορείς άλλη ώρα;", "Can you do another time?"),
         say("Η ώρα που ζήτησες δεν γίνεται, αλλά υπάρχει πρόταση για άλλη.", "The time you asked for is not possible, but another one is proposed.")]
      : [say("Πρότεινες άλλη ώρα", "You proposed another time"),
         say("Τώρα είναι η σειρά του πελάτη. Θα σε ειδοποιήσουμε.", "It is the customer's turn now. We will let you know.")];
      return customer
      ? [say("Στάλθηκε. Περιμένουμε απάντηση.", "Sent. Waiting for an answer."),
         say(`Απάντηση έως: ${until}. Θα σε ειδοποιήσουμε, δεν χρειάζεται να κάνεις κάτι.`, `Answer by: ${until}. We will let you know, there is nothing you need to do.`)]
      : [say("Σε περιμένουν. Μπορείς;", "They are waiting for you. Can you?"),
         say(`Απάντησε έως: ${until}. Μετά το αίτημα κλείνει μόνο του.`, `Answer by: ${until}. After that the request closes by itself.`)];
    // Never "was the job done?": Trustia is not the middleman, it offers the review
    case "confirmed": if (b.proposed_by && b.proposed_by !== side && !hasStarted(b.booking_date, b.start_time)) return [
        say("Μπορείς άλλη ώρα;", "Can you do another time?"),
        say("Ζητήθηκε να αλλάξει η ώρα του ραντεβού. Εσύ αποφασίζεις.", "The other side asks to move the appointment. It is up to you.")];
      return ask
      ? customer
        ? reviewed
          ? [say("Το ραντεβού πέρασε", "The appointment has passed"), say("Έχεις ήδη γράψει κριτική. Μπορείς να την αλλάξεις στο προφίλ του επαγγελματία.", "You have already written a review. You can change it on the professional's profile.")]
          : [isForgotten(b) ? say("Το ραντεβού πέρασε", "The appointment has passed") : say("Πώς πήγε;", "How did it go?"),
           say("Αν έγινε η δουλειά, μπορείς να γράψεις κριτική, καλή ή κακή.", "If the job was done, you can write a review, good or bad.")]
        : [isForgotten(b) ? say("Το ραντεβού πέρασε", "The appointment has passed") : say("Ζήτα την κριτική σου", "Ask for your review"),
           say("Αν έγινε η δουλειά, δείξε στον πελάτη το QR παρακάτω ή στείλε του τον σύνδεσμο.", "If the job was done, show the customer the QR below or send them the link.")]
      : [say("Το ραντεβού κλείστηκε", "The appointment is booked"),
         say("Βάλ' το στο ημερολόγιό σου. Θα σου το θυμίσουμε μία μέρα πριν.", "Add it to your calendar. We will remind you the day before.")];
    case "completed": return customer
      ? reviewed
        ? [say("Ευχαριστούμε για την κριτική!", "Thank you for your review!"), say("Έτσι ξεχωρίζουν όσοι το αξίζουν.", "It helps good professionals stand out.")]
        : [say("Πώς πήγε;", "How did it go?"), say("Γράψε δυο λόγια, καλά ή κακά. Βοηθάς τον επόμενο να διαλέξει.", "Write a few words, good or bad. You help the next person choose.")]
      : [say("Η δουλειά έγινε", "The job is done"), say("Ζητήσαμε από τον πελάτη μια κριτική.", "We asked the customer for a review.")];
    case "declined": return customer
      ? [say("Αυτή τη φορά δεν γίνεται", "Not this time"), say(`Η απάντηση από: ${other}`, `The answer from ${other}`)]
      : [say("Είπες ότι δεν μπορείς", "You said you can't"), say("Ο πελάτης ειδοποιήθηκε. Δεν χρειάζεται κάτι άλλο.", "We have told the customer. There is nothing else you need to do.")];
    case "expired": if (b.proposed_by === "professional") return [say("Το αίτημα έκλεισε", "The request closed"),
        customer ? say("Δεν απάντησες στην πρόταση για άλλη ώρα. Μπορείς να στείλεις νέο αίτημα.", "You did not answer the proposal for another time. You can send a new request.")
                 : say("Ο πελάτης δεν απάντησε στην πρόταση για άλλη ώρα.", "The customer did not answer the proposal for another time.")];
      return customer
      ? [say("Δεν ήρθε απάντηση", "There was no answer"), say("Το αίτημα έκλεισε, για να μην περιμένεις άλλο.", "The request closed, so that you do not wait any longer.")]
      : [say("Το αίτημα έκλεισε", "The request closed"), say("Δεν απαντήθηκε εγκαίρως. Η ώρα είναι πάλι ελεύθερη.", "It was not answered in time. The time slot is free again.")];
    case "no_show": return [say("Δεν έγινε", "It did not happen"),
      customer ? say("Αν θέλεις, γράψε μια κριτική για όσα έζησες.", "If you like, write a review of what happened.")
               : say("Ο πελάτης μπορεί να το διορθώσει, αν έγινε τελικά.", "The customer can correct this, if it did happen.")];
    default: if (b.cancelled_by === "admin" && !customer) return [say("Το ραντεβού ακυρώθηκε", "The appointment was cancelled"),
        say("Το ακύρωσε το Trustia και ο πελάτης ειδοποιήθηκε. Μην πας στο ραντεβού.", "Trustia cancelled it and told the customer. Please do not go.")];
      // The message (155) may say that there were complaints. The page does not repeat it
      if (b.cancelled_by === "admin") return [say("Το ραντεβού ακυρώθηκε", "The appointment was cancelled"),
        say("Ο επαγγελματίας δεν είναι πια στο Trustia.", "The professional is no longer on Trustia.")];
      return b.cancelled_by === side
      ? [say("Το ακύρωσες", "You cancelled it"), say("Η άλλη πλευρά ειδοποιήθηκε.", "We have let the other side know.")]
      : [say("Το ραντεβού ακυρώθηκε", "The appointment was cancelled"),
         customer ? say("Λυπόμαστε για την αναστάτωση.", "Sorry about the trouble.") : say("Η ώρα είναι πάλι ελεύθερη.", "The time slot is free again.")];
  }
}

export default async function BookingPage({ params }: { params: PageParams }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const en  = locale === "en";
  const fmt = formatter(en);
  const say: Say = (greek, english) => (en ? english : greek);
  // An address that is no booking id would be an error in the database
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`${en ? "/en" : ""}/bookings/${id}`)}`);

  const [{ data, error }, { data: customer }, categories] = await Promise.all([
    supabase.from("bookings").select(
      "id, customer_id, professional_id, status, cancelled_by, booking_date, start_time, end_time, arrival_minutes, description, address, area_id, " +
      "customer_name, customer_phone, customer_email, decline_reason, cancel_reason, services, total_price, created_at, " +
      "category_id, response_deadline, repeat_of, booking_mode, proposed_by, proposed_date, proposed_start, customer_happened, professional_happened, " +
      "professionals(user_id, first_name, last_name, slug, category_id, category_ids, booking_mode)",
    ).eq("id", id).maybeSingle(),
    supabase.from("customers").select("id").eq("user_id", user.id).maybeSingle(),
    getCategories(),
  ]);
  if (error) throw new Error(`[booking] not read: ${error.message}`);
  const b = data as unknown as Booking | null;

  // Admins can read every booking; this page is only for the two sides
  const side: BookingSide | null = !b ? null
    : customer && b.customer_id === customer.id ? "customer"
    : b.professionals?.user_id === user.id ? "professional" : null;
  if (!b || !side) notFound();

  const isCustomer = side === "customer";
  // A stopped profile cannot be read, but the appointment stands: only the name (migration 176)
  const { data: hidden } = isCustomer && !b.professionals
    ? await supabase.rpc("my_hidden_professionals").eq("professional_id", b.professional_id).maybeSingle<{ first_name: string; last_name: string; category_id: string }>()
    : { data: null };
  const pro        = b.professionals ?? (hidden && { ...hidden, user_id: null, slug: null });
  const proName    = pro ? `${pro.first_name} ${pro.last_name}` : say("Επαγγελματίας", "Professional");
  const other      = isCustomer ? proName : b.customer_name?.trim() || say("Πελάτης", "Customer");
  // Their trade no longer takes bookings on the site: this one goes on, the next is a call
  const callAgain  = !!pro && bookingWay(categories, pro) === "contact";
  // Empty when the professional has several trades and we do not know which one it was
  const category   = findCategory(categories, b.category_id);
  const trade      = b.category_id ?? pro?.category_id ?? "";
  const started    = hasStarted(b.booking_date, b.start_time);
  /** Still ahead of them: photos and phone number can change */
  const ahead      = !started && ["pending", "confirmed"].includes(b.status);
  const canSayDone = canSayHappened(b.booking_date, b.start_time);
  const answered   = isCustomer ? b.customer_happened : b.professional_happened;
  const time       = b.start_time?.slice(0, 5) ?? null;
  // After an air conditioning or heating job: "remind me next year"
  const offersReminder = isCustomer && b.status === "completed" && !!pro && Object.hasOwn(SEASONS, trade);

  // Only the professional reads how far it is from the areas they chose
  const { data: areas } = isCustomer || !b.area_id ? { data: [] } : await supabase.from("professional_areas").select("area_id").eq("professional_id", b.professional_id);
  const job = jobPlaceLine(b.area_id, (areas ?? []).map((a) => a.area_id as string), locale);

  const [{ data: phone }, { data: written }, { data: reminder }, { data: standing }, { data: fact }] = await Promise.all([
    isCustomer && b.status === "confirmed" ? supabase.rpc("booking_phone", { p_booking_id: b.id }) : { data: null },
    b.status === "completed" || b.status === "no_show" || (b.status === "confirmed" && started)
      ? supabase.rpc("booking_reviewed", { p_booking_id: b.id }) // a later job can have its own review (migration 141)
      : { data: null },
    offersReminder
      ? supabase.from("service_reminders").select("next_on").eq("customer_id", b.customer_id).eq("category_id", trade).maybeSingle()
      : { data: null },
    // Has this professional stopped the requests of the customer, or reported them? (157)
    isCustomer ? { data: null } : supabase.rpc("customer_standing", { p_booking_id: b.id }).maybeSingle<{ blocked: boolean; reported: boolean }>(),
    isCustomer ? { data: null } : supabase.rpc("customer_facts", { p_booking_id: b.id }).maybeSingle<Fact>(),
  ]);
  const reviewed = written === true;
  // Taken down by the staff: then no "thank you", but the reason, as on the
  // profile. A newer review that is up (migration 141) comes first
  let down: string | undefined;
  if (isCustomer && reviewed) {
    const [{ data: why }, { count: up }] = await Promise.all([
      supabase.rpc("my_review_down", { p_professional_id: b.professional_id }),
      supabase.from("reviews").select("id", { count: "exact", head: true })
        .eq("professional_id", b.professional_id).eq("customer_id", b.customer_id).eq("status", "active").is("deleted_at", null),
    ]);
    if (up === 0) down = REVIEW_REASONS[why as ReviewReason]?.author(say);
  }
  const ask      = b.status === "confirmed" && arrivalOver(b) && answered === null;
  const [title, text] = down
    ? [say("Κατεβάσαμε την κριτική σου", "We took your review down"), say(`Λόγος: ${down}.`, `Reason: ${down}.`)]
    : story(b, side, other, ask, reviewed, say, en);
  const declined = b.status === "declined";
  const reason   = declined ? null : reasonLabel(b.cancel_reason, say);

  // Others are offered after a "no", and once half of the time to answer has passed
  // eslint-disable-next-line react-hooks/purity -- a server component runs once per request
  const now      = Date.now();
  const created  = new Date(b.created_at).getTime();
  const halfTime = !!b.response_deadline && now >= created + (new Date(b.response_deadline).getTime() - created) / 2;
  // The professional never came: others are offered, and not the same one again
  const neverCame   = isCustomer && b.status === "no_show" && b.cancel_reason === "professional_absent";
  // Also when the professional cannot be read any more, as after a ban: then the customer needs others most
  const offerOthers = isCustomer && (neverCame || !started) && (
    neverCame
    || ["declined", "expired"].includes(b.status)
    || (b.status === "cancelled" && b.cancelled_by !== "customer")
    || (b.status === "pending" && (halfTime || b.proposed_by === "professional")));

  // ── The four steps at the top ──
  const steps = [say("Αίτημα", "Request"), say("Απάντηση", "Answer"), say("Ραντεβού", "Appointment"), say("Κριτική", "Review")];
  const reached = { pending: 1, confirmed: 2, completed: reviewed && !down ? 4 : 3 }[b.status];
  const closed  = reached === undefined;

  // ── Google Calendar: a link that the person opens; nothing is sent by us ──
  const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day   = (plus: number) => new Date(new Date(`${b.booking_date}T00:00:00Z`).getTime() + plus * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
  const from  = time ? greekTime(b.booking_date, time) : null;
  const until = b.arrival_minutes && time ? arrivalEnd(time, b.arrival_minutes) : b.end_time;
  const to    = from && (until ? greekTime(b.booking_date, until) : new Date(from.getTime() + 3_600_000));
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE", text: `${other} (Trustia)`, dates: from && to ? `${stamp(from)}/${stamp(to)}` : `${day(0)}/${day(1)}`,
    details: `https://www.trustia.gr${en ? "/en" : ""}/bookings/${b.id}`,
  })}`;

  const card: React.CSSProperties = { backgroundColor: "var(--color-bg-elevated)", borderRadius: "var(--corner)", padding: "1.25rem" };
  const link: React.CSSProperties = { color: "var(--color-primary-text)", fontWeight: 600, textDecoration: "none" };
  const badge = STATUS_STYLE[b.status] ?? STATUS_STYLE.pending;

  return (
    <div className="page stack">
      <RefreshWhileWaiting waiting={b.status === "pending" || (b.status === "confirmed" && !!b.proposed_by)} />

      <Link href={isCustomer ? "/my-bookings" : "/dashboard?tab=bookings"} style={{ ...link, display: "inline-flex", alignItems: "center", gap: "0.25rem", fontSize: "0.875rem", alignSelf: "flex-start", padding: "0.375rem 0" }}>
        <ChevronLeft size={17} aria-hidden="true" />
        {say("Οι κρατήσεις μου", "My bookings")}
      </Link>

      {/* ── What happened, whose turn it is ── */}
      <section style={{ ...card, display: "flex", flexDirection: "column", gap: "1.125rem", padding: "1.5rem 1.25rem" }}>
        {!closed && (
          <ol aria-label={say("Πού βρίσκεται το ραντεβού", "Where the appointment stands")} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(4, 1fr)" }}>
            {steps.map((name, i) => {
              const done = i < reached, current = i === reached;
              return (
                <li key={name} aria-current={current ? "step" : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.375rem", position: "relative", textAlign: "center" }}>
                  {i > 0 && <span aria-hidden="true" style={{ position: "absolute", top: "13px", right: "50%", width: "100%", height: "2px", backgroundColor: i <= reached ? "var(--color-primary-fill)" : "var(--color-border)" }} />}
                  <span aria-hidden="true" style={{
                    position: "relative", zIndex: 1 /* above the line of the next step */, width: "28px", height: "28px", borderRadius: "50%", display: "grid", placeItems: "center", fontSize: "0.8125rem", fontWeight: 700,
                    backgroundColor: done ? "var(--color-primary-fill)" : "var(--color-bg)", color: done ? "#fff" : current ? "var(--color-primary-text)" : "var(--color-text-muted)",
                    border: `2px solid ${done || current ? "var(--color-primary)" : "var(--color-border)"}`,
                  }}>
                    {done ? <Check size={15} /> : i + 1}
                  </span>
                  <span style={{ fontSize: "0.75rem", fontWeight: current ? 700 : 500, color: done || current ? "var(--color-text)" : "var(--color-text-muted)" }}>{name}</span>
                </li>
              );
            })}
          </ol>
        )}

        <div>
          {closed && (
            <span style={{ display: "inline-flex", marginBottom: "0.625rem", padding: "0.25rem 0.75rem", borderRadius: "99px", fontSize: "0.8rem", fontWeight: 700, backgroundColor: badge.bg, color: badge.color }}>
              {statusLabel(b.status, say)}
            </span>
          )}
          <h1 className="title-section" style={{ marginBottom: "0.5rem" }}>{title}</h1>
          <p style={{ fontSize: "1rem", lineHeight: 1.6, color: "var(--color-text-muted)", margin: 0 }}>
            {text}{down && <>{" "}<Link href="/contact" style={link}>{say("Γράψε μας αν διαφωνείς", "Write to us if you disagree")}</Link></>}
          </p>
          {b.customer_happened !== null && b.professional_happened !== null && b.customer_happened !== b.professional_happened && (
            <p style={{ fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text)", margin: "0.5rem 0 0" }}>
              {say("Λέτε διαφορετικά πράγματα για το αν έγινε. Μιλήστε μεταξύ σας: το Trustia δεν κρίνει ποιος έχει δίκιο.", "You say different things about whether it was done. Please talk to each other: Trustia does not judge who is right.")}
            </p>
          )}
          {/* The ready reply, as the customer reads it. The professional sees what was sent */}
          {declined && (
            <blockquote style={{ margin: "0.75rem 0 0", padding: "0.75rem 1rem", borderLeft: "3px solid var(--color-accent)", borderRadius: "0 10px 10px 0", backgroundColor: "var(--color-accent-bg)", fontSize: "1rem", lineHeight: 1.6, color: "var(--color-text)" }}>
              {declineReply(b.decline_reason, say)}
            </blockquote>
          )}
          {reason && closed && (
            <p style={{ fontSize: "0.9375rem", color: "var(--color-text)", margin: "0.5rem 0 0" }}><strong>{say("Λόγος:", "Reason:")}</strong> {reason}</p>
          )}
        </div>

        {isCustomer && !reviewed && canReview(b) && (
          <div><ReviewButton open={b.status === "confirmed"} bookingId={b.id} professionalId={b.professional_id} professionalName={proName} customerId={b.customer_id} /></div>
        )}
        {b.status === "confirmed" && !started && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", alignItems: "center" }}>
            {/* A plain link: the phone itself offers to add the file to its calendar */}
            <a href={`/api/bookings/${b.id}/calendar${en ? "?lang=en" : ""}`} className="ui-btn ui-btn-primary ui-btn-md">
              <CalendarPlus size={16} aria-hidden="true" />{say("Στο ημερολόγιό μου", "Add to my calendar")}
            </a>
            <a href={google} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-ghost ui-btn-md">Google Calendar</a>
          </div>
        )}
        <BookingActions
          bookingId={b.id} side={side} status={b.status} started={started} canSayDone={canSayDone} answered={answered} booking={b}
          playable={SITE_IS_DEMO && !!b.professionals && (!b.professionals.user_id || isDemoProfessional(b.professional_id))}
        />
      </section>

      {/* ── The same professional once more: the form opens filled in ── */}
      {isCustomer && !neverCame && pro?.slug && ["completed", "cancelled", "no_show", "expired"].includes(b.status) && (
        <section style={{ ...card, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.75rem" }}>
            <p style={{ margin: 0, flex: "1 1 200px", fontSize: "0.9375rem", lineHeight: 1.5, color: "var(--color-text)" }}>
              <strong>{say("Θέλεις το ίδιο ξανά;", "Want the same again?")}</strong>{" "}
              {callAgain ? say("Το τηλέφωνο είναι στο προφίλ.", "The phone number is on the profile.") : say("Το αίτημα είναι έτοιμο, διαλέγεις μόνο μέρα.", "The request is ready, you only choose the day.")}
            </p>
            <Button variant={b.status === "completed" && !reviewed ? "outline" : "primary"} href={`/professional/${pro.slug}${callAgain ? "" : `?again=${b.id}`}`}>{callAgain ? <Phone size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}{callAgain ? say("Κάλεσε ξανά", "Call again") : say("Κλείσε ξανά", "Book again")}</Button>
          </div>
          {offersReminder && (
            <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "0.5rem" }}>
              <ServiceReminder categoryId={trade} bookingId={b.id} initialNext={reminder?.next_on ?? null} />
            </div>
          )}
        </section>
      )}

      {/* ── While there is still news to come ── */}
      {(b.status === "pending" || (b.status === "confirmed" && !started)) && (
        <PushInvite reason={!isCustomer ? "requests" : b.status === "pending" ? "answer" : "news"} />
      )}

      {/* ── The code of this one job: the customer opens this same page
             and writes a review that counts double ── */}
      {!isCustomer && !reviewed && b.status !== "no_show" && canReview(b) && (
        <section style={{ ...card, display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>{say("Ζήτα την κριτική τώρα", "Ask for the review now")}</h2>
            <p style={{ margin: "0.375rem 0 0", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
              {say("Δείξε το QR στον πελάτη ή στείλε του τον σύνδεσμο. Ανοίγει μόνο με τον δικό του λογαριασμό, και η κριτική μετράει διπλά.", "Show the QR to the customer or send them the link. It only opens with their own account, and the review counts double.")}
            </p>
          </div>
          <ShareBox url={`https://www.trustia.gr${en ? "/en" : ""}/bookings/${b.id}`} label={say("QR για κριτική", "QR for a review")} message={say("Ευχαριστώ για την εμπιστοσύνη! Θα με βοηθούσε πολύ η γνώμη σου, καλή ή κακή:", "Thank you for your trust! Your opinion, good or bad, would help me a lot:")} />
        </section>
      )}

      {offerOthers && <SimilarProfessionals bookingId={b.id} categoryId={trade || null} time={time} locale={locale} dayPassed={neverCame} onlyIfFound={b.status === "pending"} />}

      {/* ── The facts ── */}
      <section style={{ ...card, display: "flex", flexDirection: "column", gap: "0.875rem", fontSize: "0.9375rem", color: "var(--color-text)" }}>
        <div>
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, margin: 0 }}>
            {isCustomer && pro?.slug ? <Link href={`/professional/${pro.slug}`} style={link}>{other}</Link> : <IconText icon={User}>{other}</IconText>}{" "}
            {isCustomer ? <DemoLabel id={b.professional_id} /> : <CustomerFact fact={fact} en={en} />}
          </h2>
          {category && (
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
              <CategoryLabel id={category.id}>{en ? category.nameEn : category.nameEl}</CategoryLabel>
            </p>
          )}
        </div>
        <ModeLabel mode="date" size={16}>{dayLabel(b.booking_date, en)}</ModeLabel>
        {time && <IconText icon={Clock}>{hourText(b, say)}</IconText>}
        {isCustomer && phone && <a href={`tel:${phone}`} style={link}><IconText icon={Phone}>{phone}</IconText></a>}
        {/* The customer's own number, while the professional may need it */}
        {isCustomer && ahead && <BookingPhone bookingId={b.id} phone={b.customer_phone} />}
        {!isCustomer && ahead && !b.customer_phone && (
          <span style={{ color: "var(--color-text-muted)" }}><IconText icon={Phone}>{say("Δεν άφησε τηλέφωνο", "No phone number was left")}</IconText></span>
        )}
        {!isCustomer && b.customer_phone && <a href={`tel:${b.customer_phone}`} style={link}><IconText icon={Phone}>{b.customer_phone}</IconText></a>}
        {!isCustomer && b.customer_email && <a href={`mailto:${b.customer_email}`} style={{ ...link, overflowWrap: "anywhere" }}><IconText icon={Mail}>{b.customer_email}</IconText></a>}
        {job && <IconText icon={MapPin}>{job.place}{job.outside && <strong style={{ color: "var(--color-warning-text)" }}> · {job.outside}</strong>}</IconText>}
        {b.address && <IconText icon={MapPin}>{b.address}</IconText>}

        {!!b.services?.length && (
          <ul style={{ listStyle: "none", margin: 0, padding: "0.75rem 0.875rem", borderRadius: "10px", backgroundColor: "var(--color-bg-light)", display: "flex", flexDirection: "column", gap: "0.375rem" }}>
            {b.services.map((s, i) => (
              <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{s.name} <span style={{ color: "var(--color-text-muted)" }}>({fmt.duration(s.duration)})</span></span>
                <strong style={{ textAlign: "right" }}>{priceText(s.price, say)}</strong>
              </li>
            ))}
            {b.services.length > 1 && (
              <li style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--color-border)", paddingTop: "0.375rem", fontWeight: 700 }}>
                <span>{say("Σύνολο", "Total")}</span><span style={{ textAlign: "right" }}>{totalText(b.services, say)}</span>
              </li>
            )}
          </ul>
        )}
        {b.description && (
          <p style={{ margin: 0, padding: "0.625rem 0.875rem", borderRadius: "8px", borderLeft: "3px solid var(--color-border)", backgroundColor: "var(--color-bg-light)", lineHeight: 1.6, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{b.description}</p>
        )}
        <BookingPhotos bookingId={b.id} mine={isCustomer} canAdd={isCustomer && ahead} />
        <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
          {say("Το αίτημα στάλθηκε:", "Request sent:")} {momentLabel(b.created_at, en)}
          {b.repeat_of && isCustomer && <>. <Link href={`/bookings/${b.repeat_of}`} style={link}>{say("Δες το πρώτο αίτημα", "See the first request")}</Link></>}
        </p>
      </section>

      {standing && <CustomerGuard bookingId={b.id} blocked={standing.blocked} reported={standing.reported} />}
    </div>
  );
}
