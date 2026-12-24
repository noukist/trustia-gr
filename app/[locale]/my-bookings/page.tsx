// =============================================================
// app/[locale]/my-bookings/page.tsx
// =============================================================
// Customer "My Bookings" page — shows all bookings the logged-in
// user has submitted as a customer, across all professionals.
//
// AUTH FLOW
//   No session        → redirect to login
//   No customer row   → empty state (user has never booked)
//   Has customer row  → list bookings, newest first
//
// STATUS ORDER
//   pending → confirmed → completed / declined / cancelled / no_show / expired
//
// Each card links to the page of the booking (bookings/[id]).
//
// RLS
//   bookings_customer_read: customer_id IN (
//     SELECT id FROM customers WHERE user_id = auth.uid()
//   )
// =============================================================

import CategoryLabel from "@/components/ui/CategoryLabel";
import DemoLabel from "@/components/ui/DemoLabel";
import Button from "@/components/ui/Button";
import PageHead from "@/components/ui/PageHead";
import { IconText, ModeLabel } from "@/components/ui/ServiceIcons";
import type { Metadata }      from "next";
import { redirect }            from "next/navigation";
import EmailTrouble from "@/components/profile/EmailTrouble";
import BookingEmailsSetting from "@/components/profile/BookingEmailsSetting";
import { PushSetting } from "@/components/push/PushSwitch";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Clock }        from "lucide-react";
import { Link }                from "@/i18n/navigation";
import { createClient }        from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { bookingWay, findCategory, type BookingWay } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import BookingActions          from "@/components/booking/BookingActions";
import ReviewButton            from "@/components/booking/ReviewButton";
import ServiceReminder         from "@/components/booking/ServiceReminder";
import { reminderList }        from "@/lib/reminders";
import SimilarProfessionals    from "@/components/booking/SimilarProfessionals";
import { SITE_IS_DEMO, isDemoProfessional } from "@/lib/demo";
import { badgeOf, canReview, canSayHappened, hasStarted, hourText, isForgotten, momentLabel, priceText, totalText, type Proposal } from "@/lib/bookings";
import { formatter } from "@/lib/format";

// ── Next.js 16: params are a Promise ─────────────────────────
type PageParams = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "myBookings" });
  return { title: t("pageTitle") };
}

// ── DB row types ──────────────────────────────────────────────

interface DbBooking extends Proposal {
  id:              string;
  /** Empty when we do not know which of several trades it was */
  category_id:     string | null;
  professional_id: string;
  booking_date:    string;
  booking_mode:    string;
  status:          string;
  cancelled_by:    string | null;
  cancel_reason:   string | null;
  description:     string | null;
  // Full-calendar mode extras
  start_time:   string | null;
  end_time:     string | null;
  total_price:  number | null;
  arrival_minutes: number | null;
  /** The profile was stopped: only the name is known */
  hidden?: boolean;
  services:     Array<{ name: string; duration: number; price: number | null }> | null;
  created_at:   string;
  response_deadline: string | null;
  customer_happened: boolean | null;
  professionals: {
    user_id:     string | null;
    first_name:  string;
    last_name:   string;
    slug:        string | null;
    category_id: string;
    category_ids?: string[];   // missing on a hidden profile
    booking_mode?: BookingWay;
    avatar_url:  string | null;
  } | null;
}

// =============================================================
export default async function MyBookingsPage({ params }: { params: PageParams }) {
  const { locale } = await params;
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const fmt = formatter(locale === "en");
  setRequestLocale(locale);
  const categories = await getCategories();

  const t          = await getTranslations({ locale, namespace: "myBookings" });
  const tStatuses  = await getTranslations({ locale, namespace: "dashboard.bookings" });
  const supabase   = await createClient();

  // ── Auth ───────────────────────────────────────────────────
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login?next=${locale === "en" ? "/en" : ""}/my-bookings`);

  // ── Resolve customer row ───────────────────────────────────
  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  mustRead("customer", customerError);

  // ── Fetch bookings (empty array if no customer row yet) ────
  const rows: DbBooking[] = [];

  if (customer) {
    const { data, error } = await supabase
      .from("bookings")
      .select(
        "id, professional_id, booking_date, booking_mode, status, cancelled_by, cancel_reason, description, " +
        "category_id, start_time, end_time, arrival_minutes, total_price, services, created_at, response_deadline, customer_happened, " +
        "proposed_by, proposed_date, proposed_start, " +
        "professionals(user_id, first_name, last_name, slug, category_id, category_ids, booking_mode, avatar_url)",
      )
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false })
      .limit(100);

    // An unread list must not look like "no bookings yet"
    mustRead("own bookings", error);
    if (data) {
      rows.push(...(data as unknown as DbBooking[]));
      // A stopped profile cannot be read, but the appointment stands: only the name (migration 176)
      if (rows.some((b) => !b.professionals)) {
        const { data: hidden } = await supabase.rpc("my_hidden_professionals");
        const names = new Map(((hidden ?? []) as { professional_id: string; first_name: string; last_name: string; category_id: string }[]).map((p) => [p.professional_id, p]));
        for (const b of rows) {
          const known = b.professionals ? null : names.get(b.professional_id);
          if (known) { b.professionals = { ...known, user_id: null, slug: null, avatar_url: null }; b.hidden = true; }
        }
      }
    }
  }

  // Which jobs they can still write about: not twice in a month (migration 141)
  const { data: toReview } = customer ? await supabase.rpc("my_bookings_to_review") : { data: null };
  const writable = new Set((toReview ?? []) as string[]);

  // The yearly service reminders this customer asked for
  const { data: reminders } = customer
    ? await supabase.from("service_reminders").select("category_id, next_on").eq("customer_id", customer.id)
    : { data: null };

  // A row means that this person switched the emails off
  const { data: emailsOff } = await supabase
    .from("email_unsubscribes").select("id").eq("user_id", user.id).limit(1);

  // Sort: pending → confirmed → others (Supabase already sorts by created_at desc)
  const pending   = rows.filter((b) => b.status === "pending");
  const confirmed = rows.filter((b) => b.status === "confirmed" && !isForgotten(b));
  const others    = rows.filter((b) => isForgotten(b) || !["pending","confirmed"].includes(b.status));
  const ordered   = [...pending, ...confirmed, ...others];

  // ── Render ─────────────────────────────────────────────────
  return (
    <div className="page">
      <PageHead title={t("title")} picture="calendar">{ordered.length === 0 && t("emptyHint")}</PageHead>
      {ordered.length > 0 && <p style={{ margin: "-0.75rem 0 0.75rem" }}><a href="#messages" className="quiet-link">{say("Ειδοποιήσεις", "Messages")}</a></p>}

      {/* ── Empty state ── */}
      {ordered.length === 0 ? (
        <Button size="lg" href="/services">{t("browseBtn")}</Button>
      ) : (
        /* ── Booking list ── */
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

          {/* Pending count badge */}
          {pending.length > 0 && (
            <p
              style={{
                fontSize:        "0.8125rem",
                fontWeight:      700,
                color:           "var(--color-warning-text)",
                backgroundColor: "var(--color-warning-bg)",
                display:         "inline-flex",
                padding:         "0.25rem 0.875rem",
                borderRadius:    "99px",
                alignSelf:       "flex-start",
              }}
            >
              {tStatuses("pendingBadge", { count: pending.length })}
            </p>
          )}

          {ordered.map((booking) => {
            const pro    = booking.professionals;
            const cat    = findCategory(categories, booking.category_id);
            const style  = badgeOf(booking, say);
            const label  = style.label;
            const isPending = booking.status === "pending";
            // Nobody will answer for a made-up profile, so the customer can play it
            const canTryAnswer = SITE_IS_DEMO && isPending && !!pro && !booking.hidden && (!pro.user_id || isDemoProfessional(booking.professional_id));
            const started = hasStarted(booking.booking_date, booking.start_time);
            // A "no" or no answer at all, and there is still time to ask someone else
            const neverCame    = booking.status === "no_show" && booking.cancel_reason === "professional_absent";
            const needsAnother = (neverCame || !started)
              && (neverCame || ["declined", "expired"].includes(booking.status) || (booking.status === "cancelled" && booking.cancelled_by !== "customer"));

            const dateLabel = fmt.weekday(booking.booking_date);

            return (
              <div
                key={booking.id}
                role="group"
                aria-label={[pro && `${pro.first_name} ${pro.last_name}`, dateLabel].filter(Boolean).join(", ")}
                style={{
                  backgroundColor: "var(--color-bg-elevated)",
                  border:          isPending
                    ? "2px solid var(--color-primary)"
                    : "none",
                  borderRadius:    "var(--corner)",
                  padding:         "1.25rem",
                  display:         "flex",
                  flexDirection:   "column",
                  gap:             "0.75rem",
                }}
              >
                {/* ── Top row: professional name + status badge ── */}
                <div
                  style={{
                    display:        "flex",
                    justifyContent: "space-between",
                    alignItems:     "flex-start",
                    flexWrap:       "wrap",
                    gap:            "0.5rem",
                  }}
                >
                  <div>
                    {/* Professional link */}
                    {pro ? (
                      pro.slug ? (
                        <Link
                          href={`/professional/${pro.slug}`}
                          style={{
                            fontWeight:     700,
                            fontSize:       "0.975rem",
                            color:          "var(--color-primary-text)",
                            textDecoration: "none",
                          }}
                        >
                          {pro.first_name} {pro.last_name}
                        </Link>
                      ) : (
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize:   "0.975rem",
                            color:      "var(--color-text)",
                          }}
                        >
                          {pro.first_name} {pro.last_name}
                        </span>
                      )
                    ) : (
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize:   "0.975rem",
                          color:      "var(--color-text-muted)",
                        }}
                      >
                        {t("unknownPro")}
                      </span>
                    )}
                    {pro && <>{" "}<DemoLabel id={booking.professional_id} /></>}
                    {/* Category */}
                    {cat && (
                      <p
                        style={{
                          fontSize: "0.8rem",
                          color:    "var(--color-text-muted)",
                          margin:   "0.125rem 0 0",
                        }}
                      >
                        <CategoryLabel id={cat.id}>{locale === "en" ? cat.nameEn : cat.nameEl}</CategoryLabel>
                      </p>
                    )}
                  </div>

                  {/* Status badge */}
                  <span
                    style={{
                      display:         "inline-flex",
                      padding:         "0.25rem 0.75rem",
                      backgroundColor: style.bg,
                      color:           style.color,
                      borderRadius:    "99px",
                      fontSize:        "0.8rem",
                      fontWeight:      700,
                      whiteSpace:      "nowrap",
                    }}
                  >
                    {label}
                  </span>
                </div>

                {/* ── Date ── */}
                <p
                  style={{
                    fontSize:  "0.875rem",
                    color:     "var(--color-text)",
                    margin:    0,
                    fontWeight: 600,
                  }}
                >
                  <ModeLabel mode="date" size={16}>{dateLabel}</ModeLabel>
                </p>

                {/* ── The hour, if there is one ── */}
                {booking.start_time && (
                  <p
                    style={{
                      fontSize:  "0.875rem",
                      color:     "var(--color-text)",
                      margin:    0,
                      fontWeight: 600,
                    }}
                  >
                    <IconText icon={Clock}>{hourText(booking, say)}</IconText>
                  </p>
                )}

                {/* ── Services list (full-calendar mode only) ── */}
                {booking.booking_mode === "full" && booking.services && booking.services.length > 0 && (
                  <div
                    style={{
                      backgroundColor: "var(--color-bg-light)",
                      borderRadius:    "8px",
                      padding:         "0.5rem 0.75rem",
                      borderLeft:      "3px solid var(--color-primary)",
                    }}
                  >
                    {booking.services.map((svc, i) => (
                      <p
                        key={i}
                        style={{
                          fontSize: "0.8rem",
                          color:    "var(--color-text)",
                          margin:   i === 0 ? 0 : "0.2rem 0 0",
                        }}
                      >
                        • {svc.name} — {fmt.duration(svc.duration)}
                        {` · ${priceText(svc.price, say)}`}
                      </p>
                    ))}
                    {booking.services.length > 1 && (
                      <p
                        style={{
                          fontSize:   "0.85rem",
                          fontWeight: 700,
                          color:      "var(--color-primary-text)",
                          margin:     "0.4rem 0 0",
                        }}
                      >
                        {say("Σύνολο", "Total")}: {totalText(booking.services, say)}
                      </p>
                    )}
                  </div>
                )}

                {/* ── Customer note / description ── */}
                {booking.description && (
                  <p
                    style={{
                      fontSize:        "0.875rem",
                      color:           "var(--color-text-muted)",
                      margin:          0,
                      lineHeight:      1.6,
                      backgroundColor: "var(--color-bg-light)",
                      padding:         "0.5rem 0.75rem",
                      borderRadius:    "8px",
                      borderLeft:      "3px solid var(--color-border)",
                    }}
                  >
                    {booking.description}
                  </p>
                )}

                {needsAnother && (
                  <SimilarProfessionals
                    bookingId={booking.id}
                    categoryId={booking.category_id ?? pro?.category_id ?? null}
                    time={booking.start_time?.slice(0, 5) ?? null}
                    locale={locale}
                    dayPassed={neverCame}
                  />
                )}

                {isPending && !booking.proposed_by && booking.response_deadline && (
                  <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
                    {say("Απάντηση έως:", "Answer by:")} {momentLabel(booking.response_deadline, locale === "en")}
                  </p>
                )}

                <BookingActions
                  bookingId={booking.id} side="customer" status={booking.status} started={started}
                  canSayDone={canSayHappened(booking.booking_date, booking.start_time)}
                  answered={booking.customer_happened} booking={booking} playable={canTryAnswer}
                />

                {/* ── Submitted on + action buttons ── */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                  <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
                    {tStatuses("submittedOn")}{" "}
                    {fmt.short(booking.created_at)}
                  </p>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
                    <Link href={`/bookings/${booking.id}`} style={{ padding: "0.375rem 0", fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary-text)" }}>
                      {say("Δες το ραντεβού", "See the appointment")}
                    </Link>
                    {!neverCame && pro?.slug && ["completed", "cancelled", "no_show", "expired"].includes(booking.status) && (
                      <Link href={`/professional/${pro.slug}${bookingWay(categories, pro) === "contact" ? "" : `?again=${booking.id}`}`} style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary-dark)" }}>
                        {bookingWay(categories, pro) === "contact" ? say("Κάλεσε ξανά", "Call again") : say("Κλείσε ξανά", "Book again")}
                      </Link>
                    )}
                    {/* Review: from the hour of the appointment on, where we have a pro */}
                    {pro && customer && writable.has(booking.id) && canReview(booking) && (
                      <ReviewButton
                        open={booking.status === "confirmed"}
                        bookingId={booking.id}
                        professionalId={booking.professional_id}
                        professionalName={`${pro.first_name} ${pro.last_name}`}
                        customerId={customer.id}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Phone and emails on/off ── under the bookings, with a link to them from the top */}
      <div id="messages" style={{ marginTop: "2.5rem", scrollMarginTop: "6rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <h2 className="title-section">{say("Ειδοποιήσεις", "Messages")}</h2>
        <PushSetting />
        <BookingEmailsSetting initialOn={!emailsOff?.length} />
        {customer && (
          <section id="service-reminders" style={{ scrollMarginTop: "6rem", padding: "1rem 1.25rem", borderRadius: "var(--corner)", backgroundColor: "var(--color-bg)" }}>
            <h2 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)" }}>{say("Να σου θυμίζουμε το service;", "Shall we remind you of the service?")}</h2>
            <p style={{ margin: "0.375rem 0 0.5rem", fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
              {say("Ένα μήνυμα τον χρόνο, πριν από τη σεζόν. Μόνο αν το ανοίξεις εσύ, και το κλείνεις όποτε θέλεις.", "One message a year, before the season. Only if you turn it on, and you can turn it off any time.")}
            </p>
            {reminderList((id) => !!findCategory(categories, id), (id) => !!reminders?.some((r) => r.category_id === id)).map((id) => (
              <ServiceReminder key={id} categoryId={id} initialNext={reminders?.find((r) => r.category_id === id)?.next_on ?? null} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
