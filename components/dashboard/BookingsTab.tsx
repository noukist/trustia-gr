// =============================================================
// components/dashboard/BookingsTab.tsx
// =============================================================
// Server Component — shows a professional's bookings list.
//
// DATA
//   Fetches from bookings table filtered by professional_id.
//   RLS: bookings_professional_read policy allows this.
//
// ORDERING
//   pending → confirmed → completed/declined/cancelled/no_show/expired
//   Within each group: newest first.
//
// ACTIONS
//   The buttons are in components/booking/BookingActions.tsx, the same
//   as on the page of each booking (bookings/[id]).
// =============================================================

import CustomerFact, { type Fact } from "@/components/booking/CustomerFact";
import { MapPin, User, Phone, Mail } from "lucide-react";
import ObjectPicture from "@/components/three/ObjectPicture";
import { IconText } from "@/components/ui/ServiceIcons";
import CategoryLabel from "@/components/ui/CategoryLabel";
import { findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import { createClient }    from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { Link }            from "@/i18n/navigation";
import BookingActions      from "@/components/booking/BookingActions";
import { badgeOf, canSayHappened, hasStarted, hourText, isForgotten, momentLabel, priceText, totalText, type Proposal } from "@/lib/bookings";
import BookingEmailsSetting from "@/components/profile/BookingEmailsSetting";
import { PushSetting } from "@/components/push/PushSwitch";
import { formatter } from "@/lib/format";
import { jobPlaceLine } from "@/lib/job-place";
import { getLocale, getTranslations } from "next-intl/server";

// ── DB row type ───────────────────────────────────────────────

// Shape of each entry in the services JSONB column
interface BookingService {
  service_id?: string;
  name:        string;
  duration:    number;   // minutes
  price:       number | null;  // null: by agreement
}

interface DbBooking extends Proposal {
  id:              string;
  category_id:     string | null;
  professional_id: string;
  end_time:        string | null;
  booking_date:   string;
  start_time:     string | null;
  arrival_minutes: number | null;
  booking_mode:   string;
  status:         string;
  description:    string | null;
  customer_name:  string | null;
  customer_phone: string | null;
  customer_email: string | null;
  total_price:    number | null;
  services:       BookingService[] | null;  // JSONB — populated for "full" mode bookings
  created_at:     string;
  response_deadline:     string | null;
  professional_happened: boolean | null;
  /** Where the job is: an area or a village (lib/job-place.ts) */
  area_id: string | null;
}

// ── Component ─────────────────────────────────────────────────

export default async function BookingsTab({
  professionalId,
  severalTrades = false,
}: {
  professionalId: string;
  severalTrades?: boolean;
}) {
  // Get locale for date formatting + load translations
  const locale   = await getLocale();
  const t        = await getTranslations({ locale, namespace: "dashboard.bookings" });
  const supabase = await createClient();
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const categories = await getCategories();
  const tradeName  = (id: string) => {
    const category = findCategory(categories, id);
    return category && <CategoryLabel id={id}>{say(category.nameEl, category.nameEn)}</CategoryLabel>;
  };
  const fmt = formatter(locale === "en");

  // Open ones are read on their own. In one list of 50 by date, a busy
  // professional's request for tomorrow was pushed out by 50 later bookings.
  const read = (open: boolean) => supabase
    .from("bookings")
    .select(
      "id, professional_id, booking_date, start_time, end_time, arrival_minutes, booking_mode, status, " +
      "category_id, description, customer_name, customer_phone, customer_email, " +
      "total_price, services, created_at, response_deadline, professional_happened, " +
      "proposed_by, proposed_date, proposed_start, area_id",
    )
    .eq("professional_id", professionalId)
    .filter("status", open ? "in" : "not.in", "(pending,confirmed)")
    .order("booking_date", { ascending: false })
    .limit(open ? 500 : 50);

  // One fact about each customer who waits; the list works without it
  const [open, past, facts] = await Promise.all([read(true), read(false), supabase.rpc("customer_facts")]);
  const factOf = new Map(((facts.data ?? []) as Fact[]).map((f) => [f.booking_id, f]));
  mustRead("bookings of the professional", open.error ?? past.error); // not "no bookings yet"

  const rows = [...(open.data ?? []), ...(past.data ?? [])] as unknown as DbBooking[];

  // To say when a job is outside the areas they chose
  const { data: areas } = await supabase.from("professional_areas").select("area_id").eq("professional_id", professionalId);
  const chosen = (areas ?? []).map((a) => a.area_id as string);

  // How they hear of a request. A row means that this person switched the emails off
  const { data: { user } } = await supabase.auth.getUser();
  const { data: off } = await supabase
    .from("email_unsubscribes").select("id").eq("user_id", user?.id ?? "").limit(1);
  const settings = <><PushSetting /><BookingEmailsSetting initialOn={!off?.length} forProfessional /></>;

  // Sort: pending → confirmed → all others (newest booking_date first within each group)
  const pending   = rows.filter((b) => b.status === "pending");
  const confirmed = rows.filter((b) => b.status === "confirmed" && !isForgotten(b));
  const others    = rows.filter((b) => isForgotten(b) || !["pending", "confirmed"].includes(b.status));
  const ordered   = [...pending, ...confirmed, ...others];

  // ── Empty state ───────────────────────────────────────────

  if (ordered.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          border:          "1.5px solid var(--color-border)",
          borderRadius:    "14px",
          padding:         "1.5rem",
        }}
      >
        <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="calendar" size={104} /></div>
          <h2
            style={{
              fontSize:     "1.125rem",
              fontWeight:   700,
              color:        "var(--color-text)",
              marginBottom: "0.5rem",
            }}
          >
            {t("empty")}
          </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
            {t("emptyHint")}
          </p>
        </div>
      </div>
      {settings}
      </div>
    );
  }

  // ── List ──────────────────────────────────────────────────

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

      {/* ── Header row ── */}
      <div
        style={{
          display:        "flex",
          justifyContent: "space-between",
          alignItems:     "center",
          flexWrap:       "wrap",
          gap:            "0.5rem",
        }}
      >
        <h2
          style={{
            fontWeight: 700,
            fontSize:   "1rem",
            color:      "var(--color-text)",
            margin:     0,
          }}
        >
          {t("title", { count: ordered.length })}
        </h2>

        {/* Pending count badge — draws attention */}
        {pending.length > 0 && (
          <span
            style={{
              display:         "inline-flex",
              padding:         "0.25rem 0.75rem",
              backgroundColor: "var(--color-warning-bg)",
              color:           "var(--color-warning-text)",
              borderRadius:    "99px",
              fontSize:        "0.8rem",
              fontWeight:      700,
            }}
          >
            {t("pendingBadge", { count: pending.length })}
          </span>
        )}
      </div>

      {/* ── Booking cards ── */}
      {ordered.map((booking) => {
        const style       = badgeOf(booking, say);
        const label       = style.label;
        const isPending   = booking.status === "pending";

        // Format the booking date in the user's locale
        const dateLabel = fmt.weekday(booking.booking_date);
        // Append start time if present (strip seconds from HH:MM:SS)
        const job = jobPlaceLine(booking.area_id, chosen, locale);
        const timeLabel = booking.start_time ? ` — ${booking.arrival_minutes ? hourText(booking, say) : booking.start_time.slice(0, 5)}` : "";

        return (
          <div
            key={booking.id}
            role="group"
            aria-label={[booking.customer_name, dateLabel + timeLabel].filter(Boolean).join(", ")}
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          isPending
                ? "1.5px solid var(--color-warning-border)"   // amber highlight for pending
                : "1.5px solid var(--color-border)",
              borderRadius:    "14px",
              padding:         "1.25rem",
              display:         "flex",
              flexDirection:   "column",
              gap:             "0.875rem",
            }}
          >
            {/* Date + status */}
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
                <p
                  style={{
                    fontWeight: 700,
                    color:      "var(--color-text)",
                    margin:     "0 0 0.25rem",
                    fontSize:   "0.975rem",
                    lineHeight: 1.3,
                  }}
                >
                  {dateLabel}{timeLabel}
                </p>
                <p style={{ fontSize: "0.775rem", color: "var(--color-text-muted)", margin: 0 }}>
                  {t("submittedOn")}{" "}
                  {fmt.short(booking.created_at)}
                </p>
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

            {/* Which of their trades it is about, when they have several */}
            {severalTrades && booking.category_id && tradeName(booking.category_id)}

            {/* Customer contact (if provided in the booking) */}
            {(booking.customer_name || booking.customer_phone || booking.customer_email) && (
              <div
                style={{
                  display:    "flex",
                  flexWrap:   "wrap",
                  gap:        "1rem",
                  fontSize:   "0.875rem",
                  color:      "var(--color-text)",
                }}
              >
                {booking.customer_name && (
                  <IconText icon={User}>{booking.customer_name}</IconText>
                )}
                <CustomerFact fact={factOf.get(booking.id)} en={locale === "en"} />
                {booking.customer_phone && (
                  <a
                    href={`tel:${booking.customer_phone}`}
                    style={{ color: "var(--color-primary-text)", textDecoration: "none", fontWeight: 600 }}
                  >
                    <IconText icon={Phone}>{booking.customer_phone}</IconText>
                  </a>
                )}
                {booking.customer_email && (
                  <a
                    href={`mailto:${booking.customer_email}`}
                    style={{ color: "var(--color-primary-text)", textDecoration: "none" }}
                  >
                    <IconText icon={Mail}>{booking.customer_email}</IconText>
                  </a>
                )}
              </div>
            )}

            {/* Where the job is, and whether they go there */}
            {job && (
              <div style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                <IconText icon={MapPin}>{job.place}{job.outside && <strong style={{ color: "var(--color-warning-text)" }}> · {job.outside}</strong>}</IconText>
              </div>
            )}

            {/* Services breakdown (full-calendar mode only) */}
            {booking.services && booking.services.length > 0 && (
              <div
                style={{
                  backgroundColor: "var(--color-bg-light)",
                  border:          "1px solid var(--color-border)",
                  borderRadius:    "8px",
                  padding:         "0.625rem 0.875rem",
                  display:         "flex",
                  flexDirection:   "column",
                  gap:             "0.375rem",
                }}
              >
                {/* Header */}
                <p
                  style={{
                    fontSize:   "0.75rem",
                    fontWeight: 600,
                    color:      "var(--color-text-muted)",
                    margin:     0,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  {t("servicesLabel")}
                </p>
                {/* Service rows */}
                {booking.services.map((svc, i) => (
                  <div
                    key={i}
                    style={{
                      display:        "flex",
                      justifyContent: "space-between",
                      alignItems:     "center",
                      gap:            "0.75rem",
                      fontSize:       "0.875rem",
                      color:          "var(--color-text)",
                    }}
                  >
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      {svc.name}
                      <span style={{ color: "var(--color-text-muted)", marginLeft: "0.375rem" }}>
                        ({fmt.duration(svc.duration)})
                      </span>
                    </span>
                    <span style={{ fontWeight: 600 }}>
                      {priceText(svc.price, say)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Description / notes from the customer */}
            {booking.description && (
              <p
                style={{
                  fontSize:        "0.875rem",
                  color:           "var(--color-text-muted)",
                  margin:          0,
                  lineHeight:      1.6,
                  backgroundColor: "var(--color-bg-light)",
                  padding:         "0.625rem 0.875rem",
                  borderRadius:    "8px",
                  borderLeft:      "3px solid var(--color-border)",
                }}
              >
                {booking.description}
              </p>
            )}

            {/* Total price (for full-calendar bookings with service catalog) */}
            {booking.services && booking.services.length > 1 && (
              <p
                style={{
                  fontSize:   "0.875rem",
                  fontWeight: 700,
                  color:      "var(--color-text)",
                  margin:     0,
                }}
              >
                {t("total")}: {totalText(booking.services, say)}
              </p>
            )}

            {isPending && !booking.proposed_by && booking.response_deadline && (
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
                {say("Απάντησε έως:", "Answer by:")} {momentLabel(booking.response_deadline, locale === "en")}
              </p>
            )}

            <BookingActions
              bookingId={booking.id} side="professional" status={booking.status}
              started={hasStarted(booking.booking_date, booking.start_time)}
              canSayDone={canSayHappened(booking.booking_date, booking.start_time)}
              answered={booking.professional_happened} booking={booking}
            />
            <Link href={`/bookings/${booking.id}`} style={{ alignSelf: "flex-start", padding: "0.375rem 0", fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary-text)" }}>
              {say("Δες το ραντεβού", "See the appointment")}
            </Link>
          </div>
        );
      })}

      {settings}
    </div>
  );
}
