// =============================================================
// app/dashboard/page.tsx
// =============================================================
// Professional dashboard — auth-gated server component.
//
// AUTH FLOW
//   1. No session               → redirect /login
//   2. Session but no pro row   → redirect / (customer account)
//   3. Session + pro row        → render dashboard
//
// TABS (via ?tab= URL param)
//   overview     (default) — stats, what the profile still needs, quick actions
//   profile      — placeholder
//   bookings     — placeholder
//   reviews      — placeholder
//   subscription — plan, trial status, payment methods
//
// DATA FETCHED
//   professionals row (current user)
//   subscriptions row (latest, for the professional)
// =============================================================

import { callName } from "@/lib/greeting";
import { placeName } from "@/lib/places";
import { useSay } from "@/lib/say";
import ObjectPicture from "@/components/three/ObjectPicture";
import CategoryLabel from "@/components/ui/CategoryLabel";
import React, { use }          from "react";
import { Link }          from "@/i18n/navigation";   // locale-aware Link
import { redirect }       from "next/navigation";     // redirect — we prefix locale manually below
import type { Metadata } from "next";
import {
  CheckCircle2, AlertCircle, ExternalLink,
  Eye, Phone, Calendar, Star,
  CreditCard, Clock, Building2, Lock,
} from "lucide-react";

import { createClient }  from "@/lib/supabase/server";
import { groupsOf, toPlans, type PlanOption } from "@/lib/pricing";
import { STORED_PLANS, type StoredPlan } from "@/lib/constants";
import { getPlans } from "@/lib/prices-server";
import { booksOnline, findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { useLocale, useTranslations } from "next-intl";
import DashboardNav    from "@/components/dashboard/DashboardNav";
import Button          from "@/components/ui/Button";
import { IconText }    from "@/components/ui/ServiceIcons";
import ProfileEditor   from "@/components/dashboard/ProfileEditor";
import ServicesEditor  from "@/components/dashboard/ServicesEditor";
import { mustRead } from "@/lib/supabase/must-read";
import PortfolioEditor from "@/components/dashboard/PortfolioEditor";
import BookingsTab          from "@/components/dashboard/BookingsTab";
import ProfileQr from "@/components/dashboard/ProfileQr";
import ProfileSteps from "@/components/dashboard/ProfileSteps";
import WaitingRequests from "@/components/dashboard/WaitingRequests";
import ListPlace from "@/components/dashboard/ListPlace";
import { PushInvite, PushSetting } from "@/components/push/PushSwitch";
import ReviewsTab           from "@/components/dashboard/ReviewsTab";
import AvailabilityEditor   from "@/components/dashboard/AvailabilityEditor";
import BusinessPageEditor  from "@/components/dashboard/BusinessPageEditor";
import TradesEditor, { type TradeFind } from "@/components/dashboard/TradesEditor";
import LicenceEditor        from "@/components/dashboard/LicenceEditor";
import ReferralsTab         from "@/components/dashboard/ReferralsTab";
import PayNowButton         from "@/components/dashboard/PayNowButton";
import PlanChooser          from "@/components/dashboard/PlanChooser";
import MembershipCard       from "@/components/dashboard/MembershipCard";
import type { Membership }  from "@/lib/member-deals";
import PaymentDemo          from "@/components/payments/PaymentDemo";
import { PAYMENTS_DEMO }    from "@/lib/payments";
import EmailTrouble from "@/components/profile/EmailTrouble";
import ProfileStanding from "@/components/dashboard/ProfileStanding";
import EmailSettings        from "@/components/profile/EmailSettings";
import AreasEditor          from "@/components/dashboard/AreasEditor";
import { useFormat } from "@/lib/format";
import DeleteAccount        from "@/components/profile/DeleteAccount";

// ── Next.js 16: params/searchParams are Promises ─────────────
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;
type PageParams       = Promise<{ locale: string }>;

// Dynamic metadata — layout template appends "| Trustia.gr"
export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("title") };
}

// ── DB row types ──────────────────────────────────────────────

interface DbProfessional {
  id:              string;
  slug:            string | null;
  first_name:      string;
  last_name:       string;
  phone:           string;
  email:           string;
  avatar_url:      string | null;
  category_id:     string;
  /** Every trade, the main one first (migration 160) */
  category_ids:    string[];
  tier:            "light" | "trades" | "specialists";
  city:            string | null;
  lat:             number | null;
  lng:             number | null;
  bio:             string | null;
  price_text:      string | null;
  booking_mode:    "contact" | "date" | "full";
  rating:          number;
  review_count:    number;
  profile_views:   number;   // lifetime profile page views (browser-only)
  phone_reveals:   number;   // lifetime phone-reveal clicks by logged-in users
  profile_complete: boolean;
  status:           string;
  created_at:       string;
  vacation_start:   string | null;
  vacation_end:     string | null;
}

interface DbSubscription {
  id:                  string;
  professional_id:     string;
  tier:                "light" | "trades" | "specialists";
  billing_plan:        StoredPlan;
  monthly_price:       number;
  total_amount:        number;
  payment_reference:   string;
  payment_status:      "pending" | "verified" | "failed" | "refunded";
  starts_at:           string;
  /** The end of what they have, a free place included */
  ends_at:             string;
  /** An unpaid renewal: it has no period of its own yet */
  is_renewal:          boolean;
}

// Bank, IRIS and PayPal details below are placeholders (an all-zero IBAN),
// so they stay hidden: nobody must send money to them. Fill in the real
// details and set this to true to show them.
const MANUAL_PAYMENTS_READY = false;

/** A paid plan can be renewed this many days before it ends (same in migration 023) */
const RENEWAL_WINDOW_DAYS = 30;

// ── Display label helpers (return maps from t() inside components) ─

// ── Helpers ───────────────────────────────────────────────────

/** Days remaining until a date */
function daysUntil(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

/** Progress through a period: 0-100 */
function periodProgress(startsAt: string, endsAt: string): number {
  if (startsAt >= endsAt) return 100; // a renewal that is not paid yet has no period of its own
  const total   = new Date(endsAt).getTime() - new Date(startsAt).getTime();
  const elapsed = Date.now()               - new Date(startsAt).getTime();
  return Math.min(100, Math.max(0, (elapsed / total) * 100));
}

/** Derive two-letter initials */
function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

// ── Shared UI primitives ──────────────────────────────────────

function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?:   React.CSSProperties;
}) {
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-elevated)",
        borderRadius:    "var(--corner)",
        padding:         "1.5rem",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        fontWeight:    700,
        fontSize:      "0.9375rem",
        color:         "var(--color-text)",
        margin:        "0 0 1.125rem",
        paddingBottom: "0.75rem",
        borderBottom:  "1px solid var(--color-border)",
      }}
    >
      {children}
    </p>
  );
}

// ── Stat card ─────────────────────────────────────────────────
function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon:  React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  label: string;
  value: string | number;
  sub?:  string;
}) {
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-elevated)",
        borderRadius:    "var(--corner)",
        padding:         "1.25rem",
        display:         "flex",
        flexDirection:   "column",
        gap:             "0.5rem",
      }}
    >
      <Icon size={20} style={{ color: "var(--color-primary-text)" }} />
      <p style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--color-text)", margin: 0, lineHeight: 1 }}>
        {value}
      </p>
      <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
        {label}
      </p>
      {sub && (
        <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
          {sub}
        </p>
      )}
    </div>
  );
}

// ── Progress bar ──────────────────────────────────────────────
function ProgressBar({
  value,
  color = "var(--color-primary-text)",
  height = 8,
}: {
  value:   number;
  color?:  string;
  height?: number;
}) {
  return (
    <div
      style={{
        width:           "100%",
        height:          `${height}px`,
        borderRadius:    "999px",
        backgroundColor: "var(--color-bg-light)",
        border:          "1px solid var(--color-border)",
        overflow:        "hidden",
      }}
    >
      <div
        style={{
          width:           `${value}%`,
          height:          "100%",
          borderRadius:    "999px",
          backgroundColor: color,
          transition:      "width 0.5s ease",
        }}
      />
    </div>
  );
}

// =============================================================
// TAB: OVERVIEW
// =============================================================
function OverviewTab({
  pro,
  sub,
  showWelcome,
  bookingsCount,
}: {
  pro:           DbProfessional;
  sub:           DbSubscription | null;
  showWelcome:   boolean;
  bookingsCount: number;
}) {
  const t          = useTranslations("dashboard");
  const say        = useSay();
  const fmt        = useFormat();
  const en         = useLocale() === "en";
  const cat        = findCategory(use(getCategories()), pro.category_id);
  const daysLeft   = sub ? daysUntil(sub.ends_at) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* ── Welcome banner (?welcome=1) ── */}
      {showWelcome && (
        <div
          style={{
            background:   "linear-gradient(135deg, var(--color-primary-fill) 0%, var(--color-primary-dark) 100%)",
            borderRadius: "14px",
            padding:      "1.5rem",
            color:        "#fff",
          }}
        >
          <p style={{ fontSize: "1.25rem", fontWeight: 800, margin: "0 0 0.375rem" }}>
            {t("overview.welcomeTitle")}
          </p>
          <p style={{ fontSize: "0.9375rem", margin: 0, opacity: 0.9, lineHeight: 1.5 }}>
            {t("overview.welcomeDesc")}
          </p>
        </div>
      )}

      {/* ── The profile is not public yet. Stopped or waiting for a look: see ProfileStanding ── */}
      {pro.status === "pending" && (
        <div
          style={{
            backgroundColor: "color-mix(in srgb, var(--color-accent) 10%, transparent)",
            border:          "1.5px solid color-mix(in srgb, var(--color-accent) 40%, transparent)",
            borderRadius:    "12px",
            padding:         "1rem 1.25rem",
          }}
        >
          <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9rem" }}>
            {say("Το προφίλ σου περιμένει έγκριση. Θα εμφανιστεί στις αναζητήσεις μόλις εγκριθεί.", "Your profile is waiting for approval. It will appear in searches once it is approved.")}
          </p>
        </div>
      )}

      {/* ── Expiry reminder: 14 days before the end, and after it ── */}
      {sub && daysLeft !== null && daysLeft <= 14 && (
        <div
          style={{
            backgroundColor: "var(--color-warning-bg)",
            border:          "1.5px solid var(--color-warning-border)",
            borderRadius:    "12px",
            padding:         "1rem 1.25rem",
            display:         "flex",
            alignItems:      "flex-start",
            gap:             "0.75rem",
          }}
        >
          <AlertCircle size={20} style={{ color: "var(--color-warning-text)", flexShrink: 0, marginTop: "2px" }} />
          <div>
            <p style={{ fontWeight: 700, color: "var(--color-warning-text)", margin: "0 0 0.25rem", fontSize: "0.9rem" }}>
              {daysLeft === 0
                ? say("Η περίοδός σου έληξε.", "Your period has ended.")
                : sub.payment_status === "verified"
                  ? say("Η συνδρομή σου λήγει σε ", "Your subscription ends in ") + fmt.count(daysLeft, ["ημέρα", "ημέρες"], ["day", "days"]) + "."
                  : daysLeft === 1
                    ? t("overview.trialExpiryTomorrow")
                    : t("overview.trialExpiryDays", { days: daysLeft })}
            </p>
            <p style={{ color: "var(--color-warning-text)", margin: 0, fontSize: "0.8125rem", opacity: 0.85 }}>
              {t("overview.trialPaymentCta")}{" "}
              <Link href="/dashboard?tab=subscription" style={{ fontWeight: 700, color: "var(--color-warning-text)" }}>
                {t("overview.trialPaymentLink")}
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* ── Greeting ── */}
      <div>
        <h1 className="title-page">
          {t("overview.greeting", { name: callName(pro.first_name, en ? "en" : "el") })}
        </h1>
        <p style={{ color: "var(--color-text-muted)", margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
          <CategoryLabel id={cat?.id}>{en ? cat?.nameEn : cat?.nameEl}{pro.city ? ` · ${placeName(pro.city, en ? "en" : "el")}` : ""}</CategoryLabel>
        </p>
      </div>

      {/* ── Who waits for an answer: before any number ── */}
      <WaitingRequests professionalId={pro.id} en={en} />

      {/* ── What we bring them: only how many times. How many people is for the admin ── */}
      <Card>
        <p style={{ margin: 0, fontSize: "var(--type-3)", fontWeight: 800, lineHeight: 1.35, color: "var(--color-text)" }}>
          <IconText icon={Phone} size={20}>
            {pro.phone_reveals > 0
              ? say(`Άνοιξαν το τηλέφωνό σου ${fmt.count(pro.phone_reveals, ["φορά", "φορές"], ["time", "times"])}`, `Your number was opened ${fmt.count(pro.phone_reveals, ["φορά", "φορές"], ["time", "times"])}`)
              : say("Κανείς δεν έχει ανοίξει ακόμα το τηλέφωνό σου", "Nobody has opened your number yet")}
          </IconText>
        </p>
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
          {say("Μόλις τελειώσεις μια δουλειά, ζήτα μια κριτική.", "When you finish a job, ask for a review.")}{" "}
          <Link href="/dashboard?tab=reviews" style={{ fontWeight: 600, color: "var(--color-primary-text)" }}>{say("Δες πώς", "See how")}</Link>
        </p>
      </Card>

      {/* ── Stats grid ── */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
          gap:                 "0.875rem",
        }}
      >
        <StatCard icon={Eye}      label={t("overview.stats.views")}    value={pro.profile_views}  sub={t("overview.stats.total")} />
        {(pro.booking_mode !== "contact" || bookingsCount > 0) && <StatCard icon={Calendar} label={t("overview.stats.bookings")} value={bookingsCount} sub={t("overview.stats.total")} />}
        <StatCard icon={Star}     label={t("overview.stats.rating")}   value={pro.review_count}   sub={pro.rating > 0 ? `★ ${fmt.rating(pro.rating)}` : "—"} />
      </div>

      {/* Nobody can ask for a stopped profile, and its code would open an empty page */}
      {pro.status !== "banned" && pro.status !== "inactive" && <PushInvite reason={pro.booking_mode === "contact" && !bookingsCount ? "reviews" : "requests"} />}

      {/* ── The code for cards and for sending: only once the profile can be seen ── */}
      {pro.profile_complete && pro.slug && pro.status === "active" && <ProfileQr slug={pro.slug} />}

      {/* ── What the profile still needs, then the first reviews ── */}
      <ProfileSteps pro={pro} en={en} />

      {/* ── What moves them up the lists ── */}
      {pro.profile_complete && <ListPlace en={en} />}

      {/* ── Quick actions ── */}
      <Card>
        <CardTitle>{t("overview.quickActions")}</CardTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
          <Link
            href="/dashboard?tab=profile"
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.5rem",
              padding:         "0.625rem 1.25rem",
              backgroundColor: "var(--color-primary-fill)",
              color:           "#fff",
              borderRadius:    "10px",
              fontWeight:      600,
              fontSize:        "0.875rem",
              textDecoration:  "none",
            }}
          >
            {t("overview.editProfile")}
          </Link>

          {pro.slug && (
            <Link
              href={`/professional/${pro.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display:         "inline-flex",
                alignItems:      "center",
                gap:             "0.5rem",
                padding:         "0.625rem 1.25rem",
                border:          "1.5px solid var(--color-border)",
                color:           "var(--color-text)",
                borderRadius:    "10px",
                fontWeight:      600,
                fontSize:        "0.875rem",
                textDecoration:  "none",
              }}
            >
              <ExternalLink size={14} />
              {t("overview.previewProfile")}
            </Link>
          )}
        </div>
      </Card>

    </div>
  );
}

// =============================================================
// TAB: SUBSCRIPTION
// =============================================================
function SubscriptionTab({
  pro,
  sub,
  plans,
  membership,
  payment,
}: {
  pro: DbProfessional;
  sub: DbSubscription | null;
  /** With the prices this professional pays */
  plans: PlanOption[];
  /** Null when it could not be read */
  membership: Membership | null;
  /** ?payment= after coming back from Stripe: "success", "cancelled" or "" */
  payment: string;
}) {
  const say = useSay();
  const fmt = useFormat();
  const t = useTranslations("dashboard");

  // Build label maps from translations (inside component to access t)
  const TIER_LABEL: Record<string, string> = {
    light:       t("tiers.light"),
    trades:      t("tiers.trades"),
    specialists: t("tiers.specialists"),
  };
  // Every price group of their trades: each is paid once (migration 163)
  const groups = groupsOf(use(getCategories()), pro.category_ids);
  const groupLabel = (tier: string) => [tier, ...groups.filter((g) => g !== tier)].map((g) => TIER_LABEL[g] ?? g).join(" + ");
  const PLAN_LABEL: Record<string, string> = {
    monthly: t("plans.monthly"),
    semi:    t("plans.semi"),
    annual:  t("plans.annual"),
  };
  const PAYMENT_STATUS_LABEL: Record<string, { label: string; color: string }> = {
    pending:  { label: t("subscription.paymentPending"),  color: "var(--color-warning-text)" },
    verified: { label: t("subscription.paymentVerified"), color: "var(--color-success-text)" },
    failed:   { label: t("subscription.paymentFailed"),   color: "var(--color-danger-text)" },
    refunded: { label: t("subscription.paymentRefunded"), color: "var(--color-neutral-text)" },
  };

  if (!sub) {
    return (
      <Card>
        {/* Accounts older than the subscriptions: they start their free period here */}
        <CardTitle>{say("Διάλεξε πλάνο", "Choose a plan")}</CardTitle>
        <p style={{ color: "var(--color-text-muted)", margin: "0 0 1rem", fontSize: "0.875rem" }}>
          {say("Οι πρώτοι 6 μήνες είναι δωρεάν (12 για τους πρώτους 150). Δεν χρεώνεσαι τώρα.", "The first 6 months are free (12 for the first 150). Nothing is charged now.")}
        </p>
        <PlanChooser plans={plans} tier={pro.tier} current={null} />
      </Card>
    );
  }

  const daysLeft        = daysUntil(sub.ends_at);
  const progress        = periodProgress(sub.starts_at, sub.ends_at);
  const statusMeta      = PAYMENT_STATUS_LABEL[sub.payment_status] ?? PAYMENT_STATUS_LABEL.pending;
  const isExpired       = daysLeft === 0;
  const isPaid          = sub.payment_status === "verified";

  const canRenew        = isPaid && daysLeft <= RENEWAL_WINDOW_DAYS;
  const isRenewal       = sub.is_renewal;
  const isFree          = membership?.nothingToPay ?? false; // a free place with more than 30 days left
  const endDate         = fmt.long(sub.ends_at);

  // Payment demo: when the subscription would end if it were paid now. As in
  // migration 023, the months go after the current end, or start today if over.
  const demoEnd = new Date(isExpired ? new Date() : sub.ends_at);
  demoEnd.setMonth(demoEnd.getMonth() + STORED_PLANS[sub.billing_plan]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* ── Message after coming back from the payment page ── */}
      {(payment === "success" || payment === "cancelled") && (
        <div
          role="status"
          style={{
            backgroundColor: "var(--color-primary-bg)",
            border:          "1.5px solid var(--color-primary)",
            borderRadius:    "12px",
            padding:         "1rem 1.25rem",
            fontWeight:      600,
            fontSize:        "0.9rem",
            color:           "var(--color-text)",
          }}
        >
          {payment === "cancelled"
            ? say("Η πληρωμή δεν ολοκληρώθηκε και δεν χρεώθηκες.", "The payment was not completed and you were not charged.")
            : isPaid
              ? say(`Η πληρωμή έγινε. Η συνδρομή σου ισχύει έως ${endDate}.`, `Payment received. Your subscription runs until ${endDate}.`)
              : say("Η πληρωμή στάλθηκε και επιβεβαιώνεται. Ανανέωσε τη σελίδα σε ένα λεπτό. Μην πληρώσεις ξανά.", "Your payment was sent and is being confirmed. Reload the page in a minute. Do not pay again.")}
        </div>
      )}

      {membership && <MembershipCard membership={membership} />}

      {/* ── Plan overview card: with a free place there is no plan ── */}
      {!isFree && <Card>
        <CardTitle>{t("subscription.currentPlan")}</CardTitle>

        <div
          style={{
            display:             "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap:                 "1rem",
            marginBottom:        "1.25rem",
          }}
        >
          {/* Tier */}
          <div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 0.25rem", fontWeight: 600 }}>
              {t("subscription.tier")}
            </p>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
              {groupLabel(sub.tier)}
            </p>
          </div>

          {/* Plan duration */}
          <div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 0.25rem", fontWeight: 600 }}>
              {t("subscription.planDuration")}
            </p>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
              {PLAN_LABEL[sub.billing_plan] ?? sub.billing_plan}
            </p>
          </div>

          {/* Monthly price */}
          <div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 0.25rem", fontWeight: 600 }}>
              {t("subscription.pricePerMonth")}
            </p>
            <p style={{ fontWeight: 800, color: "var(--color-primary-text)", margin: 0, fontSize: "1.25rem" }}>
              {fmt.price(sub.monthly_price)}
            </p>
          </div>

          {/* Total */}
          <div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 0.25rem", fontWeight: 600 }}>
              {t("subscription.totalAmount")}
            </p>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
              {fmt.price(sub.total_amount)} {say("με ΦΠΑ", "VAT included")}
            </p>
          </div>
        </div>

        {/* Status badge */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.3rem",
              backgroundColor: `color-mix(in srgb, ${statusMeta.color} 10%, transparent)`,
              color:           statusMeta.color,
              border:          `1px solid color-mix(in srgb, ${statusMeta.color} 30%, transparent)`,
              borderRadius:    "6px",
              padding:         "0.25rem 0.75rem",
              fontSize:        "0.8125rem",
              fontWeight:      600,
            }}
          >
            <span
              style={{
                width:           "7px",
                height:          "7px",
                borderRadius:    "50%",
                backgroundColor: statusMeta.color,
                display:         "inline-block",
              }}
            />
            {statusMeta.label}
          </span>
        </div>
      </Card>}

      {/* ── Trial / subscription period: not for a place without an end ── */}
      {!membership?.noEnd && <Card>
        <CardTitle>
          {isPaid || isRenewal ? t("subscription.subscriptionPeriod") : t("subscription.trialPeriod")}
        </CardTitle>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.625rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Clock size={16} style={{ color: isExpired ? "var(--color-danger-text)" : "var(--color-primary-text)" }} />
            <span
              style={{
                fontWeight: 700,
                fontSize:   "1.25rem",
                color:      isExpired ? "var(--color-danger-text)" : "var(--color-text)",
              }}
            >
              {isExpired
                ? t("subscription.expired")
                : daysLeft === 1
                  ? t("subscription.daysRemainingOne")
                  : t("subscription.daysRemainingPlural", { days: daysLeft })}
            </span>
          </div>
          <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            {t("subscription.endDate")} {fmt.long(sub.ends_at)}
          </span>
        </div>

        <ProgressBar
          value={progress}
          color={isExpired ? "var(--color-danger-text)" : daysLeft <= 14 ? "var(--color-warning-text)" : "var(--color-primary-text)"}
          height={12}
        />

        <p style={{ fontSize: "0.775rem", color: "var(--color-text-muted)", marginTop: "0.5rem" }}>
          {t("subscription.startDate")} {fmt.long(sub.starts_at)}
        </p>
      </Card>}

      {/* ── Change the plan before paying, or renew ── */}
      {!isFree && (!isPaid || canRenew) && (
        <Card>
          <CardTitle>{isPaid ? say("Ανανέωση συνδρομής", "Renew your subscription") : say("Το πλάνο που θα πληρώσεις", "The plan you will pay for")}</CardTitle>
          <p style={{ color: "var(--color-text-muted)", margin: "0 0 1rem", fontSize: "0.875rem" }}>
            {isExpired
              ? say("Οι μήνες που πληρώνεις ξεκινούν σήμερα.", "The months you pay for start today.")
              : say(`Οι μήνες που πληρώνεις προστίθενται μετά τις ${endDate}. Δεν χάνεις καμία ημέρα.`, `The months you pay for are added after ${endDate}. You lose no days.`)}
          </p>
          <PlanChooser key={sub.id + sub.billing_plan} plans={plans} tier={sub.tier} current={isPaid ? null : sub.billing_plan} />
        </Card>
      )}

      {/* ── Payment reference: only useful for a bank transfer or PayPal ── */}
      {MANUAL_PAYMENTS_READY && <Card>
        <CardTitle>{t("subscription.paymentCodeTitle")}</CardTitle>

        <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: "0 0 0.875rem" }}>
          {t("subscription.paymentCodeDesc")}
        </p>

        {/* Reference display */}
        <div
          style={{
            display:         "flex",
            alignItems:      "center",
            justifyContent:  "space-between",
            backgroundColor: "var(--color-primary-bg)",
            border:          "2px solid var(--color-primary)",
            borderRadius:    "12px",
            padding:         "1rem 1.25rem",
            gap:             "0.75rem",
            flexWrap:        "wrap",
          }}
        >
          <div>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-primary-text)", margin: "0 0 0.25rem", fontWeight: 700 }}>
              {t("subscription.referenceCode")}
            </p>
            <p
              style={{
                fontWeight:    800,
                fontSize:      "clamp(1.1rem, 4vw, 1.5rem)",
                color:         "var(--color-primary-text)",
                letterSpacing: "0.06em",
                margin:        0,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {sub.payment_reference || "TRS-" + new Date().getFullYear() + "-XXXX"}
            </p>
          </div>
          <ObjectPicture name="receipt" size={72} />
        </div>
      </Card>}

      {/* ── Payment methods: a demo that charges nothing (lib/payments.ts) ── */}
      {!isFree && !isPaid && PAYMENTS_DEMO && (
        <Card>
          <CardTitle>{t("subscription.paymentMethodsTitle")}</CardTitle>
          <PaymentDemo
            key={sub.id + sub.billing_plan}
            amount={sub.total_amount}
            planLabel={`${PLAN_LABEL[sub.billing_plan]}, ${groupLabel(sub.tier)}`}
            until={fmt.long(demoEnd)}
          />
        </Card>
      )}

      {/* ── Payment methods, real ── */}
      {!isFree && !isPaid && !PAYMENTS_DEMO && (
        <Card>
          <CardTitle>{t("subscription.paymentMethodsTitle")}</CardTitle>

          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

            {/* ── Stripe card payment (primary, fastest) ── */}
            <div
              style={{
                border:       "2px solid #635BFF",
                borderRadius: "12px",
                padding:      "1.25rem",
                background:   "rgba(99,91,255,0.03)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.75rem" }}>
                <div
                  style={{
                    width:           "36px",
                    height:          "36px",
                    borderRadius:    "8px",
                    background:      "#635BFF",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    color:           "#fff",
                    fontSize:        "0.75rem",
                    fontWeight:      800,
                    flexShrink:      0,
                  }}
                >
                  <CreditCard size={20} aria-hidden="true" />
                </div>
                <div>
                  <p style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-text)", margin: 0 }}>
                    {say("Κάρτα (Visa / Mastercard / Maestro)", "Card (Visa / Mastercard / Maestro)")}
                  </p>
                  <p style={{ fontSize: "0.775rem", color: "var(--color-text-muted)", margin: 0 }}>
                    {say("Άμεση ενεργοποίηση · Ασφαλής πληρωμή μέσω Stripe", "Activated at once · Secure payment through Stripe")}
                  </p>
                </div>
              </div>
              <PayNowButton
                subscriptionId={sub.id}
                professionalId={sub.professional_id}
                amountEuros={sub.total_amount}
                planLabel={`${PLAN_LABEL[sub.billing_plan]} — ${groupLabel(sub.tier)}`}
              />
            </div>

            {/* IRIS, bank transfer and PayPal: hidden until the details are real */}
            {MANUAL_PAYMENTS_READY && <>
            {/* IRIS */}
            <div
              style={{
                border:       "1.5px solid var(--color-border)",
                borderRadius: "12px",
                padding:      "1.25rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.75rem" }}>
                {/* IRIS logo placeholder (blue/teal) */}
                <div
                  style={{
                    width:           "36px",
                    height:          "36px",
                    borderRadius:    "8px",
                    background:      "linear-gradient(135deg, #003087, #009FDA)",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    color:           "#fff",
                    fontWeight:      800,
                    fontSize:        "0.7rem",
                    letterSpacing:   "0.02em",
                    flexShrink:      0,
                  }}
                >
                  IRIS
                </div>
                <div>
                  <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
                    {t("subscription.irisTitle")}
                  </p>
                  <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "0.8rem" }}>
                    {t("subscription.irisDesc")}
                  </p>
                </div>
              </div>
              {/* QR placeholder */}
              <div
                style={{
                  width:           "120px",
                  height:          "120px",
                  border:          "2px dashed var(--color-border)",
                  borderRadius:    "10px",
                  display:         "flex",
                  alignItems:      "center",
                  justifyContent:  "center",
                  color:           "var(--color-text-muted)",
                  fontSize:        "0.75rem",
                  textAlign:       "center",
                  backgroundColor: "var(--color-bg-light)",
                }}
              >
                {t("subscription.qrComingSoon")}
              </div>
            </div>

            {/* Bank transfer */}
            <div
              style={{
                border:       "1.5px solid var(--color-border)",
                borderRadius: "12px",
                padding:      "1.25rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.875rem" }}>
                <Building2 size={20} style={{ color: "var(--color-primary-text)" }} />
                <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
                  {t("subscription.bankTransferTitle")}
                </p>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {[
                  { label: t("subscription.bankName"),        value: say("Εθνική Τράπεζα", "National Bank of Greece") },
                  { label: "IBAN",                            value: "GR00 0000 0000 0000 0000 0000 000" },
                  { label: t("subscription.bankBeneficiary"), value: "Trustia.gr ΙΚΕ" },
                  { label: t("subscription.bankReference"),   value: sub.payment_reference || "—", highlight: true },
                ].map(({ label, value, highlight }) => (
                  <div
                    key={label}
                    style={{
                      display:         "flex",
                      justifyContent:  "space-between",
                      alignItems:      "center",
                      padding:         "0.5rem 0",
                      borderBottom:    "1px solid var(--color-border)",
                      gap:             "1rem",
                      flexWrap:        "wrap",
                    }}
                  >
                    <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", flexShrink: 0 }}>
                      {label}
                    </span>
                    <span
                      style={{
                        fontSize:   "0.875rem",
                        fontWeight: highlight ? 700 : 500,
                        color:      highlight ? "var(--color-primary-text)" : "var(--color-text)",
                        textAlign:  "right",
                        fontFamily: highlight ? "monospace" : "inherit",
                      }}
                    >
                      {value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* PayPal */}
            <div
              style={{
                border:       "1.5px solid var(--color-border)",
                borderRadius: "12px",
                padding:      "1.25rem",
                display:      "flex",
                alignItems:   "center",
                justifyContent: "space-between",
                gap:          "1rem",
                flexWrap:     "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                {/* PayPal logo colours */}
                <div
                  style={{
                    width:           "36px",
                    height:          "36px",
                    borderRadius:    "8px",
                    background:      "linear-gradient(135deg, #003087, #009CDE)",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    color:           "#fff",
                    fontWeight:      800,
                    fontSize:        "0.65rem",
                    flexShrink:      0,
                  }}
                >
                  PP
                </div>
                <div>
                  <p style={{ fontWeight: 700, color: "var(--color-text)", margin: 0, fontSize: "0.9375rem" }}>
                    PayPal
                  </p>
                  <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "0.8rem" }}>
                    {t("subscription.paypalDesc")}
                  </p>
                </div>
              </div>
              <a
                href="https://paypal.me/trustiagr"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display:         "inline-flex",
                  alignItems:      "center",
                  gap:             "0.375rem",
                  padding:         "0.5rem 1rem",
                  backgroundColor: "#003087",
                  color:           "#fff",
                  borderRadius:    "8px",
                  fontWeight:      600,
                  fontSize:        "0.875rem",
                  textDecoration:  "none",
                }}
              >
                <ExternalLink size={14} />
                {t("subscription.paypalBtn")}
              </a>
            </div>
            </>}

          </div>
        </Card>
      )}

    </div>
  );
}

// =============================================================
// PLACEHOLDER TAB
// =============================================================
function PlaceholderTab({ label }: { label: string }) {
  const say = useSay();
  return (
    <Card>
      <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="cone" size={96} /></div>
        <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          {label}
        </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
          {say("Αυτή η λειτουργία έρχεται σύντομα.", "This feature is coming soon.")}
        </p>
      </div>
    </Card>
  );
}

// =============================================================
// MAIN PAGE (Server Component)
// =============================================================
export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: PageParams;
  searchParams: PageSearchParams;
}) {
  const { locale } = await params;
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  setRequestLocale(locale);

  const p           = await searchParams;
  const str         = (k: string) => (Array.isArray(p[k]) ? p[k][0] : p[k]) ?? "";
  const tab         = str("tab")     || "overview";
  const showWelcome = str("welcome") === "1";

  // ── Auth check ────────────────────────────────────────────
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  // Back to the tab they asked for, e.g. from the link of an email
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`${locale === "en" ? "/en" : ""}/dashboard${tab === "overview" ? "" : `?tab=${encodeURIComponent(tab)}`}`)}`);

  // ── Professional check ────────────────────────────────────
  const { data: proRaw, error: proError } = await supabase
    .from("professionals")
    .select(
      "id, slug, first_name, last_name, avatar_url, " +
      "category_id, category_ids, tier, city, lat, lng, bio, price_text, booking_mode, " +
      "rating, review_count, profile_views, phone_reveals, profile_complete, status, created_at, " +
      "vacation_start, vacation_end",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  mustRead("own professional profile", proError);

  // If the user has no professional profile, redirect to home
  if (!proRaw) redirect(locale === "en" ? "/en" : "/");

  // Phone and email are closed to direct reading (migration 033)
  const { data: contact, error: contactError } = await supabase
    .rpc("professional_contacts")
    .eq("id", (proRaw as unknown as DbProfessional).id)
    .maybeSingle<{ phone: string | null; email: string | null }>();
  // Without them the profile form would open empty and save over the real ones
  if (contactError || !contact) throw new Error(`Contact details not read: ${contactError?.message ?? "no row"}`);

  const pro = {
    ...(proRaw as unknown as DbProfessional),
    phone: contact.phone ?? "",
    email: contact.email ?? "",
  };

  // ── Bookings count (queried directly — always accurate) ───
  const { count: bookingsCount } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("professional_id", pro.id);

  // Only the phone, unless the admin has opened bookings for one of their trades
  const canBook = booksOnline(await getCategories(), pro.category_ids);
  const way     = canBook ? pro.booking_mode : "contact";

  // ── Fetch latest subscription ─────────────────────────────
  const { data: subRaw } = await supabase
    .from("subscriptions")
    .select(
      "id, professional_id, tier, billing_plan, monthly_price, total_amount, " +
      "payment_reference, payment_status, starts_at, ends_at",
    )
    .eq("professional_id", pro.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const row = subRaw as unknown as Omit<DbSubscription, "is_renewal"> | null;

  // ── A free place, a discount or a kept price (migration 125) ──
  const { data: ownTerms, error: termsError } = await supabase.rpc("my_membership");
  if (termsError) console.error("[dashboard] membership not read:", termsError.message);
  const membership = ownTerms as Membership | null;

  const sub: DbSubscription | null = row && {
    ...row,
    // An unpaid renewal starts and ends at the end of the previous period
    is_renewal: row.payment_status !== "verified" && row.starts_at === row.ends_at,
    // "No end" is a far day here, so that nothing counts down to it
    ends_at:    membership?.noEnd ? "9999-12-31T00:00:00Z" : membership?.coveredUntil ?? row.ends_at,
  };

  // ── What this professional pays: their own price ──
  const { data: ownPrices, error: priceError } = await supabase.rpc("my_subscription_prices");
  if (priceError) console.error("[dashboard] own prices not read:", priceError.message);
  const plans = priceError ? await getPlans() : toPlans(ownPrices);

  // ── How many people found them as what (only with several trades) ──
  const { data: tradeFinds, error: findsError } = tab === "profile" && pro.category_ids.length > 1
    ? await supabase.rpc("my_trade_finds") : { data: null, error: null };
  if (findsError) console.error("[dashboard] trade finds:", findsError.message);

  // ── Derived values ────────────────────────────────────────
  const proInitials = initials(pro.first_name, pro.last_name);

  // Detect OAuth accounts so ProfileEditor can disable the email field.
  // Supabase sets app_metadata.provider to "google" or "facebook" for OAuth.
  const provider      = (user.app_metadata?.provider as string | undefined) ?? "";
  const isOAuthAccount = provider === "google" || provider === "facebook";

  // ── Translations ──────────────────────────────────────────
  const t = await getTranslations("dashboard");

  // ── Tab titles for section heading ────────────────────────
  const TAB_TITLES: Record<string, string> = {
    overview:     t("tabs.overview"),
    profile:      t("tabs.profile"),
    bookings:     t("tabs.bookings"),
    reviews:      t("tabs.reviews"),
    availability: say("Διαθεσιμότητα", "Availability"),
    areas:        say("Περιοχές", "Areas"),
    business:     say("Σελίδα Επιχείρησης", "Business page"),
    referrals:    say("Παραπομπές", "Referrals"),
    subscription: t("tabs.subscription"),
  };

  // ── Render ─────────────────────────────────────────────────
  return (
    <div
      style={{
        display:         "flex",
        minHeight:       "calc(100vh - 64px)",  // 64px = Navbar height
        backgroundColor: "var(--wall)",
      }}
    >
      {/* ── Left sidebar / mobile bottom tabs ── */}
      <DashboardNav
        tab={tab}
        proFirstName={pro.first_name}
        proSlug={pro.slug}
        avatarUrl={pro.avatar_url}
        initials={proInitials}
        bookingMode={way}
        hasBookings={!!bookingsCount}
      />

      {/* ── Main content area ── */}
      <div
        style={{
          flex:          1,
          minWidth:      0,
          padding:       "2rem 1.5rem",
          // Extra bottom padding on mobile for the fixed bottom tabs
          paddingBottom: "calc(2rem + 58px)",
          maxWidth:      "860px",
        }}
      >
        {/* Section heading */}
        {/* The overview has a greeting as main heading; the other tabs get one for screen readers */}
        {tab !== "overview" && <h1 className="sr-only">{locale === "en" ? "Dashboard" : "Πίνακας ελέγχου"}</h1>}
        <h2
          style={{
            fontSize:     "1.125rem",
            fontWeight:   700,
            color:        "var(--color-text)",
            margin:       "0 0 1.5rem",
          }}
        >
          {TAB_TITLES[tab] ?? t("tabs.overview")}
        </h2>

        <ProfileStanding />
        <EmailTrouble userId={user.id} email={user.email ?? ""} />

        {/* Tab content */}
        {tab === "subscription" ? (
          <SubscriptionTab pro={pro} sub={sub} plans={plans} membership={membership} payment={str("payment")} />
        ) : tab === "profile" ? (
          <>
            <ProfileEditor
              professionalId={pro.id}
              userId={user.id}
              initialData={{
                first_name:      pro.first_name,
                last_name:       pro.last_name,
                phone:           pro.phone,
                email:           pro.email,
                avatar_url:      pro.avatar_url,
                category_id:     pro.category_id,
                tier:            pro.tier,
                city:            pro.city,
                lat:             pro.lat,
                lng:             pro.lng,
                bio:             pro.bio,
                price_text:      pro.price_text,
                booking_mode:     pro.booking_mode,
                profile_complete: pro.profile_complete,
                vacation_start:   pro.vacation_start,
                vacation_end:     pro.vacation_end,
              }}
              isOAuthAccount={isOAuthAccount}
              canBook={canBook}
            />
            {/* ── The other trades; it starts again when the main one changes ── */}
            <TradesEditor key={pro.category_id} trades={pro.category_ids} finds={(tradeFinds ?? []) as TradeFind[]} />
            {/* ── Licence — one for each trade that needs one ── */}
            {pro.category_ids.map((id) => (
              <LicenceEditor key={id} professionalId={pro.id} categoryId={id} main={id === pro.category_id} name={`${pro.first_name} ${pro.last_name}`} />
            ))}
            {/* ── Services catalog editor — shown below profile fields ── */}
            <ServicesEditor professionalId={pro.id} />
            {/* ── Portfolio photo upload — shown below services ── */}
            <PortfolioEditor professionalId={pro.id} userId={user.id} />
            {/* ── Which emails this person gets ── */}
            <EmailSettings userId={user.id} forProfessional />
          </>
        ) : tab === "bookings" ? (
          <BookingsTab professionalId={pro.id} severalTrades={pro.category_ids.length > 1} />
        ) : tab === "reviews" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <ReviewsTab professionalId={pro.id} />
            {/* With the phone only there is no bookings page, where this switch stands */}
            {way === "contact" && !bookingsCount && <PushSetting />}
          </div>
        ) : tab === "availability" ? (
          <AvailabilityEditor professionalId={pro.id} />
        ) : tab === "areas" ? (
          <AreasEditor professionalId={pro.id} base={{ city: pro.city, lat: pro.lat, lng: pro.lng }} />
        ) : tab === "business" ? (
          <BusinessPageEditor professionalId={pro.id} userId={user.id} />
        ) : tab === "referrals" ? (
          <ReferralsTab proId={pro.id} proSlug={pro.slug} />
        ) : (
          <OverviewTab pro={{ ...pro, booking_mode: way }} sub={sub} showWelcome={showWelcome} bookingsCount={bookingsCount ?? 0} />
        )}
        {/* The very end of the profile tab */}
        {tab === "profile" && <DeleteAccount forProfessional />}
      </div>
    </div>
  );
}
