// =============================================================
// app/professional/[slug]/page.tsx
// =============================================================
// Public professional profile page (PRD §14–17, §22, §38).
// URL: trustia.gr/professional/[name-slug]
//
// Public — no login required to VIEW.
// Login required for: phone reveal, booking (handled in ActionPanel).
//
// LAYOUT (desktop)
//   [Back + Share row]
//   [Profile header card: avatar | info | badges]
//   ┌───────────────────────────┬──────────────────────┐
//   │ Left column (flex: 1)     │ Right sidebar (300px) │
//   │  - Bio & price            │  ActionPanel (sticky) │
//   │  - Services catalog       │                       │
//   │  - Portfolio gallery      │                       │
//   │  - Reviews                │                       │
//   └───────────────────────────┴──────────────────────┘
//
// LAYOUT (mobile)
//   Single column. ActionPanel renders a fixed bottom bar.
//   Extra bottom padding ensures content is never hidden behind bar.
// =============================================================

import { placeName } from "@/lib/places";
import { jsonLdText } from "@/lib/json-ld";
import CategoryLabel from "@/components/ui/CategoryLabel";
import DemoLabel from "@/components/ui/DemoLabel";
import { IconText, ModeLabel } from "@/components/ui/ServiceIcons";
import React                  from "react";
import { Link }               from "@/i18n/navigation";  // locale-aware Link
import { notFound, redirect }           from "next/navigation";
import type { Metadata }      from "next";
import { isOnVacation, openToday } from "@/lib/open-today";
import ObjectPicture from "@/components/three/ObjectPicture";
import BeforeAfterSlider from "@/components/ui/BeforeAfterSlider";
import { ArrowLeft, Building2, MapPin, TreePalm, Euro } from "lucide-react";
import ReviewBadge from "@/components/reviews/ReviewBadge";
import type { ReviewKind } from "@/lib/review-kinds";

import { pageMetadata, pageUrl }                from "@/lib/seo";
import { createClient }                        from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { setRequestLocale, getTranslations }   from "next-intl/server";
import { findCategory } from "@/lib/categories";
import { tradeOf } from "@/lib/trades";
import { getCategories } from "@/lib/categories-server";
import { isDemoProfessional }                  from "@/lib/demo";
import WhatWeChecked from "@/components/profile/WhatWeChecked";
import { licenceRule, type PublicLicence } from "@/lib/licences";
import ActionPanel                             from "@/components/professional/ActionPanel";
import type { AgainBooking }                   from "@/components/professional/BookingExtras";
import ShareButton                             from "@/components/professional/ShareButton";
import ProfileViewTracker                      from "@/components/professional/ProfileViewTracker";
import RecentlyViewedTracker                   from "@/components/professional/RecentlyViewedTracker";
import ReviewActions                           from "@/components/reviews/ReviewActions";
import { REVIEW_REASONS, type ReviewReason }   from "@/lib/review-reasons";
import ReviewFacts                             from "@/components/reviews/ReviewFacts";
import { FACTS_EMBED, type ReviewFacts as Facts } from "@/lib/review-facts";
import FavoriteButton                         from "@/components/professional/FavoriteButton";
import ReportButton                            from "@/components/professional/ReportButton";
import { AVATAR_COLORS } from "@/lib/theme";

// ── Next.js 16: params and searchParams are Promises ─────────
type PageParams       = Promise<{ locale: string; slug: string }>;
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

// ── DB row types ──────────────────────────────────────────────

interface DbProfessional {
  id:              string;
  slug:            string | null;
  first_name:      string;
  last_name:       string;
  avatar_url:      string | null;
  category_id:     string;
  /** Every trade, the main one first */
  category_ids:    string[];
  tier:            string;
  city:            string | null;
  bio:             string | null;
  price_text:      string | null;
  rating:          number;
  review_count:    number;
  review_facts:    Facts | null;
  rank:            number;
  booking_mode:    "contact" | "date" | "full";
  booking_enabled: boolean;
  vacation_start:  string | null;
  vacation_end:    string | null;
  created_at:      string;
}

interface DbService {
  id:               string;
  name_el:          string;
  name_en:          string | null;   // optional English name for bilingual display
  duration_minutes: number;
  price:            number;
  sort_order:       number;
}

interface DbPortfolioPhoto {
  id:              string;
  photo_url:       string;
  thumbnail_url:   string | null;
  caption:         string | null;
  is_before_after: boolean;
  after_photo_url: string | null;
  sort_order:      number;
}

interface DbReview {
  id:         string;
  rating:     number;
  text:       string | null;
  type:       ReviewKind;
  weight:     number;
  created_at: string;
  /** Which trade it is about, when we know (migration 162) */
  category_id: string | null;
  /** "Μαρία Π.", or null: shown as "Ανώνυμος" (migration 106) */
  author_name: string | null;
  /** The professional says that this job never happened (migration 131) */
  professional_disagrees: boolean;
  /** The professional's public answer (migration 036) */
  review_replies: { text: string } | null;
}

// ── Helper functions ──────────────────────────────────────────

/** Convert minutes to a locale-aware duration string */
function formatDuration(minutes: number, locale: string): string {
  if (locale === "en") {
    if (minutes < 60) return `${minutes} min`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (m === 0) return h === 1 ? "1 hour" : `${h} hours`;
    return `${h}h ${m}m`;
  }
  if (minutes < 60) return `${minutes} λεπτά`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return h === 1 ? "1 ώρα" : `${h} ώρες`;
  return `${h} ώρ. ${m} λεπτ.`;
}

/** Format a price number — €0 → "Free" (EN) or "Δωρεάν" (EL) */
function formatPrice(price: number, locale: string): string {
  if (price === 0) return locale === "en" ? "Free" : "Δωρεάν";
  return `€${price % 1 === 0 ? price : price.toFixed(2)}`;
}

/** Relative date formatted for the active locale */
function relativeDate(iso: string, locale: string): string {
  const diff   = Date.now() - new Date(iso).getTime();
  const days   = Math.floor(diff / 86_400_000);
  const months = Math.floor(days / 30);
  const years  = Math.floor(months / 12);
  if (locale === "en") {
    if (days  === 0) return "Today";
    if (days  === 1) return "Yesterday";
    if (days  < 30)  return `${days} days ago`;
    if (months < 12) return months === 1 ? "1 month ago" : `${months} months ago`;
    return years === 1 ? "1 year ago" : `${years} years ago`;
  }
  if (days  === 0) return "Σήμερα";
  if (days  === 1) return "Χθες";
  if (days  < 30)  return `${days} μέρες πριν`;
  if (months < 12) return months === 1 ? "1 μήνα πριν" : `${months} μήνες πριν`;
  return years === 1 ? "1 χρόνο πριν" : `${years} χρόνια πριν`;
}

// ── Rating stars ──────────────────────────────────────────────
function Stars({ locale, rating, size = "md" }: { locale: string; rating: number; size?: "sm" | "md" | "lg" }) {
  const full  = Math.floor(rating);
  const half  = rating - full >= 0.4 ? 1 : 0;
  const empty = 5 - full - half;
  const fontSize = size === "lg" ? "1.25rem" : size === "sm" ? "0.8rem" : "1rem";
  return (
    <span
      style={{ color: "var(--color-accent-text)", fontSize, letterSpacing: "-1px" }}
      role="img"
      aria-label={locale === "en" ? `${rating} out of 5 stars` : `${rating} από 5 αστέρια`}
    >
      {"★".repeat(full)}
      {half ? "½" : ""}
      {"☆".repeat(empty)}
    </span>
  );
}

// ── Initials avatar ───────────────────────────────────────────
/**
 * Fallback avatar that shows the professional's initials when no
 * photo has been uploaded. The background colour is deterministically
 * derived from the name so the same professional always gets the
 * same colour (no flash of a different colour on re-render).
 */
function InitialsAvatar({
  firstName,
  lastName,
  size = 96,
}: {
  firstName: string;
  lastName:  string;
  size?:     number;
}) {
  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();

  // Pick one of five brand-harmonious colours deterministically
  const palette = AVATAR_COLORS;
  const idx = (firstName.charCodeAt(0) + lastName.charCodeAt(0)) % palette.length;

  return (
    <div
      role="img"
      aria-label={`${firstName} ${lastName}`}
      style={{
        width:           `${size}px`,
        height:          `${size}px`,
        borderRadius:    "50%",
        backgroundColor: palette[idx],
        display:         "flex",
        alignItems:      "center",
        justifyContent:  "center",
        color:           "#fff",
        fontSize:        `${Math.round(size * 0.35)}px`,
        fontWeight:      800,
        flexShrink:      0,
        border:          "3px solid var(--color-border)",
        userSelect:      "none",
        letterSpacing:   "0.02em",
      }}
    >
      {initials}
    </div>
  );
}

// ── Section wrapper ───────────────────────────────────────────
function Section({
  title,
  children,
}: {
  title:    string;
  children: React.ReactNode;
}) {
  return (
    <section
      style={{
        backgroundColor: "var(--color-bg-elevated)",
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "14px",
        padding:         "1.5rem",
        marginBottom:    "1.25rem",
      }}
    >
      <h2
        style={{
          fontSize:      "1rem",
          fontWeight:    700,
          color:         "var(--color-text)",
          margin:        "0 0 1.125rem",
          paddingBottom: "0.75rem",
          borderBottom:  "1px solid var(--color-border)",
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

// ── generateMetadata ──────────────────────────────────────────
export async function generateMetadata({
  params,
}: {
  params: PageParams;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const t       = await getTranslations({ locale, namespace: "profile" });
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("professionals")
    .select("id, first_name, last_name, category_ids, city, rating, review_count")
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();
  mustRead("professional title", error);

  if (!data) {
    // Layout template appends "| Trustia.gr" — no manual suffix here
    return { title: t("metaNotFound"), robots: { index: false } };
  }

  // The first three trades: a longer title is cut by the search engines
  const list    = await getCategories();
  const catName = (data.category_ids as string[]).slice(0, 3).flatMap((id) => findCategory(list, id) ?? [])
    .map((c) => (locale === "en" ? c.nameEn : c.nameEl)).join(", ");
  const name    = `${data.first_name} ${data.last_name}`;

  return pageMetadata({
    locale,
    path:        `/professional/${slug}`,
    title:       `${name} — ${catName}`,   // layout adds "| Trustia.gr"
    // Without reviews there is no rating to show: "0.0 (0 reviews)" keeps people away
    description: data.review_count > 0
      ? t("metaDesc", { name, catName, city: placeName(data.city ?? "Ελλάδα", locale), rating: data.rating.toFixed(1), reviewCount: data.review_count })
      : t("metaDescNew", { name, catName, city: placeName(data.city ?? "Ελλάδα", locale) }),
    ogType:      "profile",
    // Made-up test profiles stay out of search engines
    index:       !isDemoProfessional(data.id),
    follow:      !isDemoProfessional(data.id),
  });
}

// =============================================================
// MAIN PAGE
// =============================================================
export default async function ProfessionalProfilePage({
  params,
  searchParams,
}: {
  params:       PageParams;
  searchParams: PageSearchParams;
}) {
  const { locale, slug } = await params;
  const sp = await searchParams;

  // ── Read invite code from ?invite= URL param ─────────────
  // Passed down to ReviewActions so WriteReviewModal opens automatically
  // and pre-sets the review type to 'invitation' (weight 1.0).
  const inviteCode = (Array.isArray(sp["invite"]) ? sp["invite"][0] : sp["invite"]) || null;

  // ── "Book again": the id of an older booking (?again=) ────
  const againId = /^[0-9a-f-]{36}$/i.test(String(sp["again"])) ? String(sp["again"]) : null;

  // ── From "If they came, you can leave a review" (?review=1) ──
  const reviewNow = sp["review"] === "1";
  /** What they were searching for when they found this person: lib/trades.ts */
  const searched = String(sp["trade"] ?? "");

  setRequestLocale(locale);
  const supabase  = await createClient();

  // ── 1. Fetch professional by slug ───────────────────────
  // phone and email are left out on purpose: what is loaded here can end up in
  // the HTML. The number comes from the revealPhone action, after login.
  const { data: proRaw, error: proError } = await supabase
    .from("professionals")
    .select(
      "id, slug, first_name, last_name, avatar_url, " +
      "category_id, category_ids, tier, city, bio, price_text, " +
      `${FACTS_EMBED}, ` + "rating, review_count, rank, booking_mode, booking_enabled, " +
      "vacation_start, vacation_end, created_at",
    )
    .eq("slug", slug)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();
  mustRead("professional", proError);

  if (!proRaw) {
    notFound();
  }

  const pro = proRaw as unknown as DbProfessional;

  // ── 2. Fetch services + portfolio + reviews in parallel ──
  const [servicesResult, portfolioResult, reviewsResult, licenceResult, businessResult] = await Promise.all([
    // Services catalog (required for "full" booking mode)
    supabase
      .from("professional_services")
      .select("id, name_el, name_en, duration_minutes, price, sort_order")
      .eq("professional_id", pro.id)
      .eq("active", true)
      .is("deleted_at", null)
      .order("sort_order"),

    // Portfolio photos
    supabase
      .from("portfolio_photos")
      .select(
        "id, photo_url, thumbnail_url, caption, is_before_after, after_photo_url, sort_order",
      )
      .eq("professional_id", pro.id)
      .is("deleted_at", null)
      .order("sort_order")
      .limit(20),

    // author_name: first name and initial, written by the database (migration 106)
    supabase
      .from("reviews")
      .select(
        "id, rating, text, type, weight, created_at, category_id, " +
        "author_name, professional_disagrees, review_replies(text)",
      )
      .eq("professional_id", pro.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50),

    // Licence: only its status and date, and only in trades that need one
    pro.category_ids.some((id) => licenceRule(id))
      ? supabase.rpc("public_licences", { p_professional_id: pro.id })
      : null,

    // The page of their business, if they made one
    supabase
      .from("business_pages")
      .select("slug, business_name")
      .eq("professional_id", pro.id)
      .is("deleted_at", null)
      .not("slug", "is", null)
      .maybeSingle<{ slug: string; business_name: string }>(),
  ]);
  if (licenceResult?.error) console.error("[profile] licence:", licenceResult.error.message);

  const services  = (servicesResult.data  ?? []) as unknown as DbService[];
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  // Before/after pairs first: they say the most about the work
  const portfolio = ((portfolioResult.data ?? []) as unknown as DbPortfolioPhoto[])
    .sort((a, b) => Number(b.is_before_after) - Number(a.is_before_after) || a.sort_order - b.sort_order);
  const reviews   = (reviewsResult.data   ?? []) as unknown as DbReview[];
  // Enough reviews from bookings: the first ones stay, but no longer count (migration 140)
  const firstOnesCount = !reviews.some((r) => r.type === "founding")
    || (await supabase.rpc("first_reviews_count", { p_professional_id: pro.id })).data !== false;

  // ── 3. Auth context for review CTA ──────────────────────
  // Non-blocking — anonymous users can still view the page.
  // We need: customer row, completed booking with this pro, existing review.
  const { data: { user } } = await supabase.auth.getUser();

  let reviewCustomerId:         string | null = null;
  let reviewCompletedBookingId: string | null = null;
  let takenDown:                string | null = null;
  let reviewExisting: { id: string; rating: number; text: string | null; type: string } | null = null;
  let isFavorited = false;
  let again: AgainBooking | null = null;
  let againTrade: string | null = null;

  // From a reminder, perhaps weeks after the last visit: sign in and come back
  if (againId && !user) {
    const prefix = locale === "en" ? "/en" : "";
    redirect(`/${locale}/login?next=${encodeURIComponent(`${prefix}/professional/${pro.slug ?? slug}?again=${againId}`)}`);
  }

  // The same for the message after a phone number
  if (reviewNow && !user) {
    const prefix = locale === "en" ? "/en" : "";
    redirect(`/${locale}/login?next=${encodeURIComponent(`${prefix}/professional/${pro.slug ?? slug}?review=1`)}`);
  }

  // A link for a first review opens only for the email it was made for (migration 140)
  let inviteState: string | null = null;
  if (inviteCode) {
    const { data: invitation } = await supabase.rpc("open_invitation", { p_code: inviteCode }).maybeSingle<{ id: string }>();
    if (invitation) inviteState = (await supabase.rpc("invitation_state", { p_invitation_id: invitation.id })).data as string | null;
  }

  if (user) {
    // Step 1: get customer row for this user
    const { data: custRow } = await supabase
      .from("customers")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (custRow) {
      reviewCustomerId = custRow.id;

      // Step 2: parallel — completed booking + existing review + favorite
      const [bookingRes, reviewRes, favoriteRes, againRes, downRes] = await Promise.all([
        supabase
          .from("bookings")
          .select("id")
          .eq("professional_id", pro.id)
          .eq("customer_id", custRow.id)
          .eq("status", "completed")
          .limit(1)
          .maybeSingle(),
        supabase
          .from("reviews")
          .select("id, rating, text, type")
          .eq("professional_id", pro.id)
          .eq("customer_id", custRow.id)
          .eq("status", "active") // a Global admin can also read the ones that are down
          .is("deleted_at", null)
          .maybeSingle(),
        supabase
          .from("favorites")
          .select("id")
          .eq("professional_id", pro.id)
          .eq("customer_id", custRow.id)
          .maybeSingle(),
        // Only their own booking, with this professional
        againId
          ? supabase
              .from("bookings")
              .select("description, services, category_id")
              .eq("id", againId)
              .eq("professional_id", pro.id)
              .eq("customer_id", custRow.id)
              .maybeSingle()
          : { data: null },
        supabase.rpc("my_review_down", { p_professional_id: pro.id }),
      ]);
      const reason = REVIEW_REASONS[downRes.data as ReviewReason]?.author(say);
      if (reason) takenDown = say(`Κατεβάσαμε την κριτική σου. Λόγος: ${reason}.`, `We took your review down. Reason: ${reason}.`);
      if (againRes.data) {
        const had = (againRes.data.services ?? []) as { service_id?: string }[];
        again = { description: againRes.data.description ?? "", serviceIds: had.flatMap((s) => s.service_id ?? []) };
        againTrade = againRes.data.category_id;
      }

      reviewCompletedBookingId = bookingRes.data?.id ?? null;
      reviewExisting = reviewRes.data ?? null;
      isFavorited = !!favoriteRes.data;
    }
  }

  // ── 4. Derived values ────────────────────────────────────
  const t   = await getTranslations("profile");
  const categories = await getCategories();
  const cat = findCategory(categories, pro.category_id);
  const tradeName = (id: string) => { const c = findCategory(categories, id); return c ? say(c.nameEl, c.nameEn) : id; };
  // Goes along to the phone number and the booking
  const trade = tradeOf(pro.category_ids, searched) ?? tradeOf(pro.category_ids, againTrade);
  // Locale-aware category name
  const catDispName = locale === "en" && cat?.nameEn ? cat.nameEn : cat?.nameEl ?? "";
  const name        = `${pro.first_name} ${pro.last_name}`;
  // Build modeMeta from translations — not from module-level hardcoded constant
  const bookingLabels: Record<string, string> = {
    contact: t("bookingMode.contact"),
    date:    t("bookingMode.date"),
    full:    t("bookingMode.full"),
  };
  const modeLabel = bookingLabels[pro.booking_mode] ?? pro.booking_mode;

  const worksToday = pro.booking_mode === "full" && (await openToday(supabase, pro.id)).has(pro.id);

  // Is professional currently on vacation?
  const onVacation = isOnVacation(pro);

  // ── 5. Build JSON-LD structured data ────────────────────
  // Schema.org LocalBusiness / Person markup for rich search results.
  // Helps Google show the professional in local search with rating stars.
  const jsonLd = {
    "@context":    "https://schema.org",
    "@type":       "LocalBusiness",
    name:          name,
    description:   pro.bio ?? `${catDispName} ${locale === "en" ? "in" : "στο"} ${placeName(pro.city ?? "Ελλάδα", locale)}`,
    url:           pageUrl(locale, `/professional/${pro.slug}`),
    address: pro.city
      ? {
          "@type":           "PostalAddress",
          addressLocality:   placeName(pro.city, locale),
          addressCountry:    "GR",
        }
      : undefined,
    ...(pro.avatar_url ? { image: pro.avatar_url } : {}),
    // Only with reviews that are on the page: search engines penalise ratings nobody can read
    ...(reviews.length > 0
      ? {
          aggregateRating: {
            "@type":       "AggregateRating",
            ratingValue:   pro.rating.toFixed(1),
            reviewCount:   pro.review_count,
            bestRating:    "5",
            worstRating:   "1",
          },
        }
      : {}),
    priceRange: pro.price_text ?? undefined,
  };

  // ── 5. Render ────────────────────────────────────────────
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-light)",
        minHeight:       "100vh",
        // Extra bottom padding on mobile for the fixed action bar (ActionPanel)
        paddingBottom:   "80px",
      }}
    >
      {/* ── JSON-LD structured data (never for made-up test profiles) ── */}
      {!isDemoProfessional(pro.id) && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }}
        />
      )}
      {/* ── Profile view tracker (client-only, renders null) ── */}
      <ProfileViewTracker professionalId={pro.id} />
      {/* Track this visit in customer's recently-viewed history (skipped for non-customers) */}
      <RecentlyViewedTracker professionalId={pro.id} customerId={reviewCustomerId} />
      {/* ── Topbar: Back + Share ── */}
      <div
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          borderBottom:    "1px solid var(--color-border)",
          padding:         "0.75rem 1.5rem",
        }}
      >
        <div
          style={{
            maxWidth:       "1100px",
            margin:         "0 auto",
            display:        "flex",
            justifyContent: "space-between",
            alignItems:     "center",
            flexWrap:       "wrap",
            gap:            "0.5rem",
          }}
        >
          {/* Back to results */}
          <Link
            href="/services"
            style={{
              display:        "inline-flex",
              alignItems:     "center",
              gap:            "0.375rem",
              color:          "var(--color-text-muted)",
              textDecoration: "none",
              fontSize:       "0.875rem",
              fontWeight:     500,
              padding:        "0.25rem 0",
            }}
          >
            <ArrowLeft size={16} />
            {t("back")}
          </Link>

          {/* Right group: Favorite + Share + Report */}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
            <FavoriteButton
              professionalId={pro.id}
              customerId={reviewCustomerId}
              initialFavorited={isFavorited}
            />
            <ShareButton
              proName={name}
              categoryEl={catDispName}
            />
            {/* Report button — hidden for anonymous visitors (userId null) */}
            <ReportButton
              professionalId={pro.id}
              professionalName={name}
              userId={user?.id ?? null}
            />
          </div>
        </div>
      </div>

      {/* ── Page content ── */}
      <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "1.5rem 1.5rem 0" }}>

        {/* ── Came from the professional's QR or link, but is signed out: say why they are here ── */}
        {inviteCode && !user && (
          <section style={{ backgroundColor: "var(--color-primary-bg)", border: "1.5px solid var(--color-primary)", borderRadius: "16px", padding: "1.25rem", marginBottom: "1.25rem" }}>
            <h2 style={{ margin: "0 0 0.375rem", fontSize: "1.125rem", fontWeight: 700, color: "var(--color-text)" }}>{say("Η γνώμη σου μετράει", "Your opinion counts")}</h2>
            <p style={{ margin: "0 0 1rem", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text)" }}>
              {say(`Σου ζητήθηκε μια κριτική για: ${name}. Χρειάζεται λογαριασμός, για να ξέρουν όλοι ότι τη γράφει αληθινός άνθρωπος.`, `You were asked for a review of ${name}. It needs an account, so that everybody knows a real person wrote it.`)}
              {inviteState === "other_email" && <>{" "}{say("Μπες με το email που έχει για σένα ο επαγγελματίας, γιατί ο σύνδεσμος ανοίγει μόνο με αυτό.", "Use the email that the professional has for you, because the link opens only with that one.")}</>}
            </p>
            <a className="ui-btn ui-btn-primary ui-btn-md" href={`${locale === "en" ? "/en" : ""}/login?next=${encodeURIComponent(`${locale === "en" ? "/en" : ""}/professional/${pro.slug ?? slug}?invite=${inviteCode}`)}`}>
              {say("Σύνδεση και κριτική", "Sign in and review")}
            </a>
          </section>
        )}

        {/* ── A first-review link, opened with another account ── */}
        {user && inviteState === "other_email" && (
          <section role="status" style={{ backgroundColor: "var(--color-warning-bg)", border: "1.5px solid var(--color-border)", borderRadius: "16px", padding: "1.25rem", marginBottom: "1.25rem", color: "var(--color-text)" }}>
            <h2 style={{ margin: "0 0 0.375rem", fontSize: "1.0625rem", fontWeight: 700 }}>{say("Ο σύνδεσμος είναι για άλλο email", "This link is for another email")}</h2>
            <p style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.6 }}>
              {say(`Μπήκες ως ${user.email}. Σύνδεσου με το email που έχει για σένα ο επαγγελματίας, ή ζήτα του νέο σύνδεσμο για αυτό εδώ.`, `You are signed in as ${user.email}. Sign in with the email the professional has for you, or ask them for a new link for this one.`)}
            </p>
          </section>
        )}

        {/* ── Profile header card ── */}
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            padding:         "1.75rem",
            marginBottom:    "1.25rem",
            display:         "flex",
            gap:             "1.5rem",
            alignItems:      "flex-start",
            flexWrap:        "wrap",
          }}
        >
          {/* Avatar */}
          {pro.avatar_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={pro.avatar_url}
              alt={name}
              style={{
                width:        "96px",
                height:       "96px",
                borderRadius: "50%",
                objectFit:    "cover",
                flexShrink:   0,
                border:       "3px solid var(--color-border)",
              }}
            />
          ) : (
            <InitialsAvatar
              firstName={pro.first_name}
              lastName={pro.last_name}
              size={96}
            />
          )}

          {/* Info block */}
          <div style={{ flex: 1, minWidth: "200px" }}>
            {/* Name */}
            <h1
              style={{
                fontSize:     "clamp(1.25rem, 4vw, 1.75rem)",
                fontWeight:   800,
                color:        "var(--color-text)",
                margin:       "0 0 0.3rem",
              }}
            >
              {name}{" "}
              <DemoLabel id={pro.id} />
            </h1>

            {/* Category + city */}
            <p
              style={{
                fontSize:     "1rem",
                color:        "var(--color-text-muted)",
                margin:       "0 0 0.25rem",
                display:      "flex",
                flexWrap:     "wrap",
                gap:          "0.125rem 0.875rem",
              }}
            >
              {pro.category_ids.map((id) => <CategoryLabel key={id} id={id} size={18}>{tradeName(id)}</CategoryLabel>)}
            </p>

            {pro.city && (
              <p
                style={{
                  display:    "flex",
                  alignItems: "center",
                  gap:        "0.25rem",
                  fontSize:   "0.875rem",
                  color:      "var(--color-text-muted)",
                  margin:     "0 0 0.75rem",
                }}
              >
                <MapPin size={13} />
                {placeName(pro.city, locale)}
              </p>
            )}

            {/* Their business page */}
            {businessResult.data && (
              <p style={{ margin: "0 0 0.75rem", fontSize: "0.875rem", overflowWrap: "anywhere" }}>
                <Link href={`/business/${businessResult.data.slug}`} style={{ display: "inline-block", padding: "0.25rem 0", color: "var(--color-primary-text)", fontWeight: 600 }}>
                  <IconText icon={Building2}>{say("Η επιχείρηση", "The business")}: {businessResult.data.business_name}</IconText>
                </Link>
              </p>
            )}

            {/* Rating row */}
            <div
              style={{
                display:    "flex",
                alignItems: "center",
                gap:        "0.5rem",
                flexWrap:   "wrap",
                marginBottom: "0.875rem",
              }}
            >
              {/* Empty stars and 0.0 read as a bad grade, not as no grade yet */}
              {pro.review_count === 0 ? (
                <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text-muted)" }}>
                  {say("Νέο στο Trustia, χωρίς κριτικές ακόμα", "New on Trustia, no reviews yet")}
                </span>
              ) : (
                <>
                  <Stars locale={locale} rating={pro.rating} size="lg" />
                  <span style={{ fontWeight: 700, fontSize: "1.125rem", color: "var(--color-text)" }}>
                    {pro.rating.toFixed(1)}
                  </span>
                  <span style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
                    {t("ratingCount", { count: pro.review_count })}
                  </span>
                </>
              )}
            </div>

            {/* Badges */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {/* Booking mode */}
              <span
                style={{
                  display:         "inline-flex",
                  alignItems:      "center",
                  gap:             "0.3rem",
                  backgroundColor: "var(--color-bg-light)",
                  border:          "1px solid var(--color-border)",
                  borderRadius:    "8px",
                  padding:         "0.25rem 0.625rem",
                  fontSize:        "0.8125rem",
                  fontWeight:      500,
                  color:           "var(--color-text)",
                }}
              >
                <ModeLabel mode={pro.booking_mode}>{modeLabel}</ModeLabel>
              </span>

              {/* Works today, by the professional's own calendar */}
              {worksToday && !onVacation && (
                <span
                  style={{
                    display:         "inline-flex",
                    alignItems:      "center",
                    gap:             "0.3rem",
                    backgroundColor: "var(--color-success-bg)",
                    border:          "1px solid var(--color-success-border)",
                    borderRadius:    "8px",
                    padding:         "0.25rem 0.625rem",
                    fontSize:        "0.8125rem",
                    fontWeight:      500,
                    color:           "var(--color-success-text)",
                  }}
                >
                  {t("availableToday")}
                </span>
              )}

              {/* Vacation notice — shows badge + "Returns DD/MM" when vacation_end is set */}
              {onVacation && (
                <span
                  style={{
                    display:         "inline-flex",
                    alignItems:      "center",
                    gap:             "0.3rem",
                    backgroundColor: "color-mix(in srgb, var(--color-accent) 10%, transparent)",
                    border:          "1px solid color-mix(in srgb, var(--color-accent) 30%, transparent)",
                    borderRadius:    "8px",
                    padding:         "0.25rem 0.625rem",
                    fontSize:        "0.8125rem",
                    fontWeight:      500,
                    color:           "var(--color-accent-text)",
                  }}
                >
                  <IconText icon={TreePalm} size={14}>{t("onVacationBadge")}</IconText>
                  {pro.vacation_end && (
                    <>
                      {" · "}
                      {t("onVacationUntil")}{" "}
                      {new Date(pro.vacation_end).toLocaleDateString(
                        locale === "en" ? "en-GB" : "el-GR",
                        { day: "numeric", month: "short" },
                      )}
                    </>
                  )}
                </span>
              )}

              {/* Member since */}
              <span
                style={{
                  fontSize:  "0.775rem",
                  color:     "var(--color-text-muted)",
                  alignSelf: "center",
                }}
              >
                {t("memberSince")}{" "}
                {new Date(pro.created_at).toLocaleDateString(
                  locale === "en" ? "en-US" : "el-GR",
                  { month: "long", year: "numeric" },
                )}
              </span>
            </div>
          </div>
        </div>

        {/* ── Two-column body ── */}
        <div
          style={{
            display:    "flex",
            gap:        "1.25rem",
            alignItems: "flex-start",
          }}
        >
          {/* ── Left column (main content) ── */}
          <div style={{ flex: 1, minWidth: 0 }}>

            {/* Bio & Price */}
            {(pro.bio || pro.price_text) && (
              <Section title={t("about")}>
                {pro.bio && (
                  <p
                    style={{
                      fontSize:   "0.9375rem",
                      lineHeight: 1.7,
                      color:      "var(--color-text)",
                      margin:     pro.price_text ? "0 0 1rem" : 0,
                      whiteSpace: "pre-line",
                    }}
                  >
                    {pro.bio}
                  </p>
                )}
                {pro.price_text && (
                  <div
                    style={{
                      display:         "inline-flex",
                      alignItems:      "center",
                      gap:             "0.375rem",
                      backgroundColor: "var(--color-primary-bg)",
                      border:          "1px solid var(--color-primary)",
                      borderRadius:    "8px",
                      padding:         "0.375rem 0.875rem",
                      fontSize:        "0.9375rem",
                      fontWeight:      700,
                      color:           "var(--color-primary-text)",
                    }}
                  >
                    <IconText icon={Euro}>{pro.price_text}</IconText>
                  </div>
                )}
              </Section>
            )}

            {/* What we checked and what we did not. Left out when it could not be read. */}
            {!licenceResult?.error && (
              <Section title={say("Τι έχουμε ελέγξει", "What we have checked")}>
                <WhatWeChecked trades={pro.category_ids.map((id) => ({ id, name: tradeName(id), licence: ((licenceResult?.data ?? []) as PublicLicence[]).find((l) => l.category_id === id) ?? null }))} />
              </Section>
            )}

            {/* Services catalog (PRD §17). Left out while empty */}
            {services.length > 0 && (
            <Section title={t("servicesSection", { count: services.length })}>
                <div style={{ display: "flex", flexDirection: "column", gap: "0" }}>
                  {/* On a phone the name has its own line, with duration and price under it */}
                  <style>{`
                    .svc-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.5rem; }
                    .svc-row > :first-child { overflow-wrap: anywhere; }
                    @media (max-width: 480px) {
                      .svc-head { display: none !important; }
                      .svc-row { grid-template-columns: minmax(0, 1fr) auto; gap: 0.25rem 0.5rem; }
                      .svc-row > :first-child { grid-column: 1 / -1; }
                      .svc-row > :nth-child(2) { text-align: left !important; }
                    }
                  `}</style>
                  {/* Table header */}
                  <div
                    className="svc-row svc-head"
                    style={{
                      padding:       "0.5rem 0",
                      borderBottom:  "2px solid var(--color-border)",
                      fontSize:      "0.75rem",
                      fontWeight:    700,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      color:         "var(--color-text-muted)",
                    }}
                  >
                    <span>{t("serviceHeader")}</span>
                    <span style={{ textAlign: "center" }}>{t("durationHeader")}</span>
                    <span style={{ textAlign: "right" }}>{t("priceHeader")}</span>
                  </div>

                  {/* Table rows */}
                  {services.map((svc, idx) => (
                    <div
                      key={svc.id}
                      className="svc-row"
                      style={{
                        padding:             "0.75rem 0",
                        borderBottom:
                          idx < services.length - 1
                            ? "1px solid var(--color-border)"
                            : "none",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          fontSize:  "0.9375rem",
                          color:     "var(--color-text)",
                          fontWeight: 500,
                        }}
                      >
                        {/* Show English name on EN locale if available, else Greek */}
                        {locale === "en" && svc.name_en ? svc.name_en : svc.name_el}
                      </span>
                      <span
                        style={{
                          fontSize:  "0.8125rem",
                          color:     "var(--color-text-muted)",
                          textAlign: "center",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatDuration(svc.duration_minutes, locale)}
                      </span>
                      <span
                        style={{
                          fontSize:   "0.9375rem",
                          fontWeight: 700,
                          color:      svc.price === 0 ? "var(--color-success-text)" : "var(--color-text)",
                          textAlign:  "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatPrice(svc.price, locale)}
                      </span>
                    </div>
                  ))}
                </div>
            </Section>
            )}

            {/* Portfolio gallery (PRD §16). Left out while empty */}
            {portfolio.length > 0 && (
            <Section title={t("portfolioSection", { count: portfolio.length })}>
                <div
                  style={{
                    display:             "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                    gap:                 "0.625rem",
                  }}
                >
                  {portfolio.map((photo) =>
                    photo.is_before_after && photo.after_photo_url ? (
                      /* Before / after pair: a full row, with a line to drag */
                      <figure key={photo.id} style={{ gridColumn: "1 / -1", margin: 0 }}>
                        <BeforeAfterSlider
                          before={photo.photo_url}
                          after={photo.after_photo_url}
                          beforeAlt={`${say("Πριν", "Before")}${photo.caption ? `: ${photo.caption}` : ""}`}
                          afterAlt={`${say("Μετά", "After")}${photo.caption ? `: ${photo.caption}` : ""}`}
                          ratio="4 / 3"
                        />
                        {photo.caption && (
                          <figcaption style={{ padding: "0.5rem 0.125rem 0", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{photo.caption}</figcaption>
                        )}
                      </figure>
                    ) : (
                      /* Single photo */
                      <div
                        key={photo.id}
                        style={{
                          borderRadius: "10px",
                          overflow:     "hidden",
                          position:     "relative",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.thumbnail_url ?? photo.photo_url}
                          alt={photo.caption ?? (locale === "en" ? "Photo" : "Φωτογραφία")}
                          style={{
                            width:      "100%",
                            aspectRatio: "1",
                            objectFit:  "cover",
                            display:    "block",
                          }}
                        />
                        {photo.caption && (
                          <span
                            style={{
                              position:        "absolute",
                              bottom:          0,
                              left:            0,
                              right:           0,
                              backgroundColor: "rgba(0,0,0,0.55)",
                              color:           "#fff",
                              padding:         "0.25rem 0.375rem",
                              fontSize:        "0.65rem",
                              textOverflow:    "ellipsis",
                              overflow:        "hidden",
                              whiteSpace:      "nowrap",
                            }}
                          >
                            {photo.caption}
                          </span>
                        )}
                      </div>
                    ),
                  )}
                </div>
            </Section>
            )}

            {/* Reviews section (PRD §38) */}
            <Section title={pro.review_count > 0 ? t("reviewsSection", { count: pro.review_count }) : say("Κριτικές", "Reviews")}>
              <p style={{ margin: "0 0 1rem", fontSize: "0.8125rem" }}>
                <Link href="/reviews-policy" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Πώς λειτουργούν οι κριτικές;", "How do reviews work?")}</Link>
              </p>
              <p style={{ margin: "-0.5rem 0 1rem", fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
                {say("Τις γράφουν οι χρήστες, και ο καθένας ευθύνεται για τη δική του. Το σήμα λέει από πού ήρθε κάθε κριτική, όχι αν όσα γράφει είναι αλήθεια.", "Users write them, and each is responsible for their own. The badge says where a review came from, not whether what it says is true.")}
              </p>
              <ReviewFacts facts={pro.review_facts} say={say} />
              {reviews.length === 0 ? (
                <div style={{ textAlign: "center", padding: "1.5rem 0" }}>
                  <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: "0 0 1rem" }}>
                    {pro.review_count > 0 ? t("noWrittenReviews") : t("noReviews")}
                  </p>
                  <ReviewActions
                    professionalId={pro.id}
                    professionalName={name}
                    professionalSlug={pro.slug ?? slug}
                    customerId={reviewCustomerId}
                    existingReview={reviewExisting}
                    completedBookingId={reviewCompletedBookingId}
                    inviteCode={inviteState === "other_email" ? null : inviteCode}
                    firstReview={inviteState === "first"}
                    openNow={reviewNow}
                    takenDown={takenDown}
                  />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  {reviews.map((review) => (
                    <article
                      key={review.id}
                      id={`review-${review.id}`} // the notification of an answer lands here
                      style={{
                        scrollMarginTop: "96px",
                        padding:      "1.125rem",
                        borderRadius: "10px",
                        border:       "1px solid var(--color-border)",
                        backgroundColor: "var(--color-bg-light)",
                      }}
                    >
                      {/* Review header: author + date + badge */}
                      <div
                        style={{
                          display:        "flex",
                          justifyContent: "space-between",
                          alignItems:     "flex-start",
                          marginBottom:   "0.625rem",
                          flexWrap:       "wrap",
                          gap:            "0.375rem",
                        }}
                      >
                        <div>
                          <p
                            style={{
                              fontWeight: 600,
                              fontSize:   "0.9375rem",
                              color:      "var(--color-text)",
                              margin:     0,
                            }}
                          >
                            {review.author_name ?? t("anonymous")}
                          </p>
                          <p
                            style={{
                              fontSize:  "0.775rem",
                              color:     "var(--color-text-muted)",
                              margin:    "0.15rem 0 0",
                            }}
                          >
                            {relativeDate(review.created_at, locale)}
                            {/* With one trade it says nothing new */}
                            {pro.category_ids.length > 1 && review.category_id && ` · ${say("για", "for")}: ${tradeName(review.category_id)}`}
                          </p>
                        </div>
                        <ReviewBadge disagrees={review.professional_disagrees} type={review.type} counts={review.type !== "founding" || firstOnesCount} />
                      </div>

                      {/* Stars */}
                      <div style={{ marginBottom: review.text ? "0.5rem" : 0 }}>
                        <Stars locale={locale} rating={review.rating} size="sm" />
                      </div>

                      {/* Review text */}
                      {review.text && (
                        <p
                          style={{
                            fontSize:   "0.9rem",
                            lineHeight: 1.65,
                            color:      "var(--color-text)",
                            margin:     0,
                          }}
                        >
                          {review.text}
                        </p>
                      )}

                      {/* The professional's answer */}
                      {review.review_replies && (
                        <p style={{ margin: "0.75rem 0 0", padding: "0.625rem 0.875rem", borderLeft: "3px solid var(--color-primary)", borderRadius: "8px", backgroundColor: "var(--color-primary-bg)", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                          <strong>{say(`Απάντηση: ${name}`, `Answer: ${name}`)}</strong><br />
                          {review.review_replies.text}
                        </p>
                      )}
                      {/* Not under their own review: that one they can change */}
                      {user && review.id !== reviewExisting?.id && (
                        <div style={{ marginTop: "0.375rem" }}>
                          <ReportButton professionalId={pro.id} professionalName={name} userId={user.id} reviewId={review.id} />
                        </div>
                      )}
                    </article>
                  ))}

                  {/* "Leave / edit review" CTA at the bottom */}
                  <div style={{ textAlign: "center", paddingTop: "0.5rem" }}>
                    <ReviewActions
                      professionalId={pro.id}
                      professionalName={name}
                      professionalSlug={pro.slug ?? slug}
                      customerId={reviewCustomerId}
                      existingReview={reviewExisting}
                      completedBookingId={reviewCompletedBookingId}
                      inviteCode={inviteState === "other_email" ? null : inviteCode}
                      firstReview={inviteState === "first"}
                      openNow={reviewNow}
                      takenDown={takenDown}
                    />
                  </div>
                </div>
              )}
            </Section>

          </div>

          {/* ── Right column: ActionPanel (desktop sticky; mobile = fixed bar) ── */}
          <div
            className="hidden md:block"
            style={{ width: "300px", flexShrink: 0 }}
          >
            <ActionPanel
              professionalId={pro.id}
              bookingMode={pro.booking_mode}
              bookingEnabled={pro.booking_enabled}
              proName={name}
              services={services}
              again={again}
              trade={trade}
              wide
            />
          </div>
        </div>

        {/* ── Mobile ActionPanel (fixed bottom bar, hidden on desktop) ── */}
        <div className="md:hidden">
          <ActionPanel
            professionalId={pro.id}
            bookingMode={pro.booking_mode}
            bookingEnabled={pro.booking_enabled}
            proName={name}
            services={services}
            again={again}
            trade={trade}
          />
        </div>

      </div>
    </div>
  );
}