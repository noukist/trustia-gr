// =============================================================
// app/services/page.tsx
// =============================================================
// Public search / browse page for Trustia.gr.
// Server Component — data is fetched from Supabase on every request
// so results are always fresh and pages are SSR-indexed by Google.
//
// URL shape:
//   /services                                    → browse all categories
//   /services?category=plumber                   → category filter
//   /services?category=plumber&location=Θεσσαλονίκη
//            &placeId=ChIJ…&lat=40.6&lng=22.9    → geo-filtered
//
// Filters (from URL params, applied here):
//   rating=3|4|4.5   minRating filter (gte)
//   mode=contact|date|full  booking mode filter
//   reviews=1         only professionals with ≥ 1 review
//   distance=5|10|30|60|120|any  radius in km (requires lat/lng; 60 when absent)
//   available=1       works today, by the calendar (lib/open-today.ts)
//   sort=reviews|rating|price|nearest
//
// Architecture:
//   - This file is the Server Component (reads searchParams, fetches DB)
//   - FiltersBar (client) + SortSelect (client) update URL params
//   - URL change re-renders this Server Component with fresh data
//   - Professional cards are rendered server-side (good for SEO)
// =============================================================

import CategoryLabel from "@/components/ui/CategoryLabel";
import DemoLabel from "@/components/ui/DemoLabel";
import { ModeLabel } from "@/components/ui/ServiceIcons";
import React, { use } from "react";
import { Link }  from "@/i18n/navigation";     // locale-aware Link (auto-prepends /en/ etc.)
import type { Metadata } from "next";
import { UserCircle2, MapPin, Phone, Calendar, CalendarDays, ThumbsUp } from "lucide-react";
import { FACTS_EMBED, strongestFact, type ReviewFacts } from "@/lib/review-facts";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { useTranslations, useLocale } from "next-intl"; // useLocale for cat name locale-switch

import { createClient }  from "@/lib/supabase/server";
import { pageMetadata }  from "@/lib/seo";
import { isCategoryListed } from "@/lib/areaPages";
import { isDemoProfessional, NOT_DEMO_FILTER } from "@/lib/demo";
import { mustRead } from "@/lib/supabase/must-read";
import { isOnVacation, nowInGreece, openToday } from "@/lib/open-today";
import { fetchAll }      from "@/lib/supabase/fetch-all";
import { findCategory } from "@/lib/categories";
import { doesTrade, profileHref, tradeOf } from "@/lib/trades";
import AlsoDoes from "@/components/ui/AlsoDoes";
import { getCategories } from "@/lib/categories-server";
import { ANY_DISTANCE, DEFAULT_RADIUS_KM, boundingBox, kmBetween } from "@/lib/location";
import { isSamePlace, placeName } from "@/lib/places";
import { servesPlace } from "@/lib/areas";
import { closestChosen, ENOUGH, idsWithin, nearLimit, NEAR_SETTING, searchedPlace, type Near } from "@/lib/nearby";
import { fullName } from "@/lib/settlements";
import MissingPlace from "@/components/services/MissingPlace";
import { findServices } from "@/lib/search-words";
import FiltersBar        from "@/components/services/FiltersBar";
import SearchCounter     from "@/components/services/SearchCounter";
import AskPlace          from "@/components/services/AskPlace";
import SortSelect        from "@/components/services/SortSelect";
import Button            from "@/components/ui/Button";
import Pager, { currentPage } from "@/components/ui/Pager";
import CategoryObject    from "@/components/three/CategoryObject";
import PictureGroup      from "@/components/three/PictureGroup";
import ObjectPicture     from "@/components/three/ObjectPicture";
import { getGraphics }   from "@/lib/graphics-server";
import EmailCaptureForm  from "@/components/services/EmailCaptureForm";
import { useFormat } from "@/lib/format";
import Rating from "@/components/ui/Rating";
import { newMemberEvery, withNewMembers } from "@/lib/new-members";
import MissingService    from "@/components/services/MissingService";

// ── Types ──────────────────────────────────────────────────────

/** Columns we SELECT from the professionals table */
interface DbProfessional {
  id:           string;
  slug:         string | null;
  first_name:   string;
  last_name:    string;
  avatar_url:   string | null;
  category_id:  string;
  /** Every trade, the main one first */
  category_ids: string[];
  tier:         string;
  city:         string | null;
  lat:          number | null;
  lng:          number | null;
  rating:       number;
  review_count: number;
  created_at:   string;
  review_facts?: ReviewFacts | null;
  price_text:   string | null;
  booking_mode: "contact" | "date" | "full";
  booking_enabled: boolean;
  vacation_start: string | null;
  vacation_end:   string | null;
  /** Areas chosen in the dashboard; empty when none */
  professional_areas?: { area_id: string }[];
}

interface ProfessionalWithDistance extends DbProfessional {
  /** Haversine distance in km; null when lat/lng is missing */
  distanceKm: number | null;
  /** First numeric price extracted from price_text (for sorting) */
  parsedPrice: number | null;
  /** Based far away, but chose this area in the dashboard */
  comesHere?:  boolean;
  /** The trade that was searched for, if there was one */
  foundAs:     string | null;
  /** Did not choose this place, but goes this close to it (lib/nearby.ts) */
  near?:       Near | null;
  /** Has working hours left today */
  openToday:   boolean;
}

/** Cards per page of results */
const PER_PAGE = 24;
/** How far "nearby" reaches when a search finds nobody */
const NEARBY_KM = 200;
/** More ids than this make the address of a database request too long */
const MAX_IDS_IN_URL = 150;

// ── Next.js 16: searchParams is a Promise ─────────────────────
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;
type PageParams       = Promise<{ locale: string }>;

// ── Metadata (dynamic, SEO-friendly) ─────────────────────────
export async function generateMetadata({
  params,
  searchParams,
}: {
  params:       PageParams;        // Note: was PageSearchParams — fixed to correct type
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const { locale } = await params;
  const p           = await searchParams;
  const str         = (k: string) => (Array.isArray(p[k]) ? p[k][0] : p[k]) ?? "";
  const catId       = str("category");
  const location    = str("location");
  const cat         = findCategory(await getCategories(), catId);

  // Pick locale-appropriate category name
  const catName = locale === "en" && cat?.nameEn ? cat.nameEn : cat?.nameEl;

  // Load translations for the correct locale
  // Note: layout template appends "| Trustia.gr" — do NOT add it manually here
  const t = await getTranslations({ locale, namespace: "services" });

  // Google may list two kinds of address here: the list of services, and the
  // page of a category that has enough real professionals. Every other
  // combination of filters, places and pages shows the same people again.
  const plain = Object.keys(p).every((k) => k === "category" || !str(k));

  if (cat && location) {
    return pageMetadata({
      locale, path: `/services?category=${cat.id}`,
      title:       t("catInLocation", { catName: catName!, location: placeName(location, locale) }),
      description: t("metaDescCatLocation", { catName: catName!, location: placeName(location, locale) }),
      index:       false,
    });
  }
  if (cat) {
    return pageMetadata({
      locale, path: `/services?category=${cat.id}`,
      title:       t("metaTitleCat", { catName: catName! }),
      description: t("metaDescCat", { catName: catName! }),
      index:       plain && isCategoryListed(await countRealPros(cat.id)),
    });
  }
  return pageMetadata({
    locale, path: "/services",
    title:       t("metaTitle"),
    description: t("metaDesc", { count: (await getCategories()).length }),
    index:       plain && !catId, // an unknown category is an empty page
  });
}

/** Real (not demo) professionals of a category: decides whether its page is listed */
async function countRealPros(categoryId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("professionals")
    .select("id", { count: "exact", head: true })
    .contains("category_ids", [categoryId])
    .eq("status", "active")
    .eq("profile_complete", true)
    .is("deleted_at", null)
    .or(NOT_DEMO_FILTER);
  return count ?? 0;
}

/** Extract the first number from a free-text price string (e.g. "Από €30/ώρα" → 30) */
function parsePrice(text: string | null): number | null {
  if (!text) return null;
  const match = text.match(/\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : null;
}

// ── Booking mode badge ────────────────────────────────────────
// Labels are resolved at render time via useTranslations so they
// switch language automatically.
const MODE_COLOR: Record<string, string> = {
  contact: "var(--color-neutral-text)",
  date:    "var(--color-primary-text)",
  full:    "var(--color-success-text)",
};

// ── Professional card ─────────────────────────────────────────
/** place: the searched area or village, so that a booking can say where the job is */
function ProfessionalCard({ pro, place }: { pro: ProfessionalWithDistance; place: string | null }) {
  const t        = useTranslations("services");
  const locale   = useLocale();
  const fmt      = useFormat();
  const name     = `${pro.first_name} ${pro.last_name}`;
  const cat      = findCategory(use(getCategories()), pro.foundAs ?? pro.category_id);
  // One line of what customers answered, only if most said yes
  const fact = strongestFact(pro.review_facts, (greek, english) => (locale === "en" ? english : greek));
  // Show English category name when available and locale is EN
  const catName  = locale === "en" && cat?.nameEn ? cat.nameEn : cat?.nameEl;

  // Booking mode translated label
  const modeLabel: Record<string, string> = {
    contact: t("modeContact"),
    date:    t("modeDate"),
    full:    t("modeFull"),
  };
  const modeMeta = { color: MODE_COLOR[pro.booking_mode] ?? MODE_COLOR.contact, label: modeLabel[pro.booking_mode] ?? pro.booking_mode };
  const href     = profileHref(pro, pro.foundAs, place);

  return (
    <Link
      href={href}
      style={{
        display:         "flex",
        flexDirection:   "column",
        gap:             "0",
        backgroundColor: "var(--color-bg-elevated)",
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "14px",
        overflow:        "hidden",
        textDecoration:  "none",
        color:           "inherit",
        transition:      "box-shadow 0.15s, border-color 0.15s",
      }}
      // CSS hover handled via globals (no onMouseEnter — server component-safe)
    >
      {/* ── Top accent strip ── */}
      <div
        style={{
          height:          "4px",
          backgroundColor: "var(--color-primary-fill)",
        }}
      />

      {/* Search engines may not quote made-up people */}
      <div data-nosnippet={isDemoProfessional(pro.id) || undefined} style={{ padding: "1.125rem" }}>
        {/* ── Avatar + name row ── */}
        <div
          style={{
            display:    "flex",
            alignItems: "flex-start",
            gap:        "0.875rem",
            marginBottom: "0.875rem",
          }}
        >
          {/* Avatar */}
          {pro.avatar_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={pro.avatar_url}
              alt={name}
              style={{
                width:        "56px",
                height:       "56px",
                borderRadius: "50%",
                objectFit:    "cover",
                flexShrink:   0,
                border:       "2px solid var(--color-border)",
              }}
            />
          ) : (
            <div
              style={{
                width:           "56px",
                height:          "56px",
                borderRadius:    "50%",
                backgroundColor: "var(--color-primary-bg)",
                display:         "flex",
                alignItems:      "center",
                justifyContent:  "center",
                flexShrink:      0,
                border:          "2px solid var(--color-border)",
              }}
            >
              <UserCircle2 size={32} style={{ color: "var(--color-primary-text)" }} />
            </div>
          )}

          {/* Name + category + city */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <p
              style={{
                margin:       0,
                fontWeight:   700,
                fontSize:     "1rem",
                color:        "var(--color-text)",
                display:      "flex",
                alignItems:   "center",
                gap:          "0.1rem 0.4rem",
                flexWrap:     "wrap",
              }}
            >
              <span style={{ maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
              <DemoLabel id={pro.id} />
            </p>
            {cat && (
              <p
                style={{
                  margin:   "0.2rem 0 0",
                  fontSize: "0.8125rem",
                  color:    "var(--color-text-muted)",
                }}
              >
                <CategoryLabel id={cat.id}>{catName}</CategoryLabel>
              </p>
            )}
            <AlsoDoes trades={pro.category_ids} except={pro.foundAs ?? pro.category_id} />
            {pro.city && (
              <p
                style={{
                  display:    "flex",
                  alignItems: "center",
                  flexWrap:   "wrap",
                  gap:        "0.2rem",
                  margin:     "0.2rem 0 0",
                  fontSize:   "0.775rem",
                  color:      "var(--color-text-muted)",
                }}
              >
                <MapPin size={11} />
                {placeName(pro.city, locale)}
                {(pro.near || pro.distanceKm !== null) && (
                  <span
                    style={{
                      marginLeft:      "0.25rem",
                      backgroundColor: "var(--color-primary-bg)",
                      color:           "var(--color-primary-text)",
                      borderRadius:    "999px",
                      padding:         "0 6px",
                      whiteSpace:      "nowrap",
                      fontSize:        "0.7rem",
                      fontWeight:      600,
                    }}
                  >
                    {pro.near
                      ? t("goesNear", { place: placeName(pro.near.name, locale), km: Math.max(1, Math.round(pro.near.km)) })
                      : pro.comesHere
                      ? t("comesHere")
                      : fmt.distance(pro.distanceKm!)}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* ── Rating row ── */}
        <div
          style={{
            display:        "flex",
            alignItems:     "center",
            gap:            "0.4rem",
            marginBottom:   "0.875rem",
          }}
        >
          <Rating rating={pro.rating} count={pro.review_count} joined={pro.created_at} />
        </div>
        {fact && (
          <p style={{ display: "flex", alignItems: "center", gap: "0.375rem", margin: "-0.375rem 0 0.875rem", fontSize: "0.8125rem", color: "var(--color-text)" }}>
            <ThumbsUp size={14} aria-hidden="true" style={{ flexShrink: 0, color: "var(--color-primary)" }} />
            {fact.label}: <strong>{locale === "en" ? `${fact.yes} of ${fact.all}` : `${fact.yes} από ${fact.all}`}</strong>
          </p>
        )}

        {/* ── Badges row ── */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem" }}>
          {/* Booking mode badge */}
          <span
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.25rem",
              backgroundColor: "var(--color-bg-light)",
              border:          "1px solid var(--color-border)",
              borderRadius:    "6px",
              padding:         "0.2rem 0.5rem",
              fontSize:        "0.75rem",
              color:           modeMeta.color,
              fontWeight:      500,
            }}
          >
            <ModeLabel mode={pro.booking_mode}>{modeMeta.label}</ModeLabel>
          </span>

          {/* Price badge */}
          {pro.price_text && (
            <span
              style={{
                display:         "inline-flex",
                alignItems:      "center",
                backgroundColor: "var(--color-bg-light)",
                border:          "1px solid var(--color-border)",
                borderRadius:    "6px",
                padding:         "0.2rem 0.5rem",
                fontSize:        "0.75rem",
                color:           "var(--color-text)",
                fontWeight:      500,
              }}
            >
              {pro.price_text}
            </span>
          )}

          {/* Works today, by the professional's own calendar */}
          {pro.openToday && (
            <span
              style={{
                display:         "inline-flex",
                alignItems:      "center",
                gap:             "0.25rem",
                backgroundColor: "var(--color-success-bg)",
                border:          "1px solid var(--color-success-border)",
                borderRadius:    "6px",
                padding:         "0.2rem 0.5rem",
                fontSize:        "0.75rem",
                color:           "var(--color-success-text)",
                fontWeight:      500,
              }}
            >
              {t("availableToday")}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

// ── Zero Results state ────────────────────────────────────────
function ZeroResults({
  categoryName,
  categoryId,
  location,
  place,
  lat,
  lng,
  nearbyPros,
}: {
  categoryName: string;
  categoryId:   string;
  location:     string;
  place:        string | null;
  /** null when the search has only the name of the place */
  lat:          number | null;
  lng:          number | null;
  nearbyPros:   ProfessionalWithDistance[];
}) {
  const locale = useLocale();
  const t = useTranslations("services");
  return (
    <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
      {/* Primary message */}
      <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="search" size={112} /></div>
      <h2
        style={{
          fontSize:     "1.25rem",
          fontWeight:   700,
          color:        "var(--color-text)",
          marginBottom: "0.5rem",
        }}
      >
        {categoryId ? t("noResults", { catName: categoryName }) : t("noResultsAny")}{location ? ` · ${placeName(location, locale)}` : ""}
      </h2>
      <p
        style={{
          fontSize:     "0.9375rem",
          color:        "var(--color-text-muted)",
          maxWidth:     "460px",
          margin:       "0 auto 2rem",
          lineHeight:   1.6,
        }}
      >
        {t("noResultsSub")}
      </p>

      {/* Nearby pros (proximity fallback — PRD §9) */}
      {nearbyPros.length > 0 && (
        <div style={{ marginBottom: "2rem", textAlign: "left" }}>
          <p
            style={{
              fontSize:     "0.875rem",
              fontWeight:   600,
              color:        "var(--color-text-muted)",
              marginBottom: "1rem",
              textAlign:    "center",
            }}
          >
            {t("nearbySub")}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))", gap: "0.875rem" }}>
            {nearbyPros.slice(0, 6).map((pro) => (
              <ProfessionalCard key={pro.id} pro={pro} place={place} />
            ))}
          </div>
        </div>
      )}

      {/* Email capture (PRD §9) — extracted to a Client Component
          so the parent Server Component doesn't have event handlers.
          A search by text alone has no category to wait for. */}
      {categoryId && (
      <div
        style={{
          backgroundColor: "var(--color-primary-bg)",
          border:          "1.5px solid var(--color-primary)",
          borderRadius:    "14px",
          padding:         "1.5rem",
          maxWidth:        "480px",
          margin:          "0 auto 1.5rem",
          textAlign:       "left",
        }}
      >
        <p
          style={{
            fontWeight:   700,
            fontSize:     "0.9375rem",
            color:        "var(--color-text)",
            marginBottom: "0.5rem",
          }}
        >
          {t("notifyTitle")}
        </p>
        <p
          style={{
            fontSize:     "0.8125rem",
            color:        "var(--color-text-muted)",
            marginBottom: "0.875rem",
          }}
        >
          {categoryId ? t("notifySub", { catName: categoryName }) : t("notifySubAny")}{location ? ` (${placeName(location, locale)})` : ""}.
        </p>
        <EmailCaptureForm categoryName={categoryName} categoryId={categoryId} location={location} lat={lat} lng={lng} />
      </div>
      )}

      {/* Pro recruitment CTA */}
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
        {categoryId ? t("proRecruit", { catName: categoryName }) : t("proRecruitAny")}{" "}
        <Link
          href="/register/professional"
          style={{ color: "var(--color-primary-text)", fontWeight: 600 }}
        >
          {t("proRecruitLink")}
        </Link>
      </p>
    </div>
  );
}

// ── Did you mean… ────────────────────────────────────────────
/** Services that may be what was typed. The visitor chooses, nothing is applied by itself. */
function DidYouMean({ label, options }: { label: string; options: { id: string; name: string; href: string }[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", marginBottom: "1.25rem" }}>
      <span style={{ fontSize: "0.9375rem", color: "var(--color-text)" }}>{label}</span>
      {options.map((o) => (
        <Link
          key={o.id}
          href={o.href}
          style={{
            display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 1rem", borderRadius: "999px",
            border: "1.5px solid var(--color-primary)", backgroundColor: "var(--color-primary-bg)",
            color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9375rem", textDecoration: "none",
          }}
        >
          {o.name}
        </Link>
      ))}
    </div>
  );
}

// ── Browse Mode (no search params) ───────────────────────────
function BrowseMode({ pictures }: {
  /** Pictures of the 3D objects instead of emoji (admin setting) */
  pictures: boolean;
}) {
  // Display categories grouped by tier with links to /services?category=X
  const t      = useTranslations("services");
  const locale = useLocale();

  const categories = use(getCategories());
  const light       = categories.filter((c) => c.tier === "light");
  const trades      = categories.filter((c) => c.tier === "trades");
  const specialists = categories.filter((c) => c.tier === "specialists");

  // Tier labels built after t() is ready — not at module scope
  const tiers = [
    { label: t("browseTierLight"),       cats: light },
    { label: t("browseTierTrades"),      cats: trades },
    { label: t("browseTierSpecialists"), cats: specialists },
  ];

  return (
    <div style={{ maxWidth: "960px", margin: "0 auto", padding: "2rem 1.5rem" }}>
      <div className="page-top">
       <div>
      <h1
        style={{
          fontSize:     "clamp(1.5rem, 4vw, 2rem)",
          fontWeight:   800,
          color:        "var(--color-text)",
          marginBottom: "0.5rem",
        }}
      >
        {t("allServices")}
      </h1>
      <p
        style={{
          fontSize:     "1rem",
          color:        "var(--color-text-muted)",
          margin:       0,
        }}
      >
        {t("allServicesSub", { count: categories.length })}
      </p>
       </div>
       <PictureGroup main="electrician" left="painter" right="hairdresser" size={210} />
      </div>

      {tiers.map(({ label, cats }) => (
        <section key={label} style={{ marginBottom: "2.5rem" }}>
          <h2
            style={{
              fontSize:      "0.8rem",
              fontWeight:    700,
              textTransform: "uppercase",
              letterSpacing: "0.07em",
              color:         "var(--color-text-muted)",
              marginBottom:  "1rem",
            }}
          >
            {label}
          </h2>

          <div
            style={{
              display:             "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
              gap:                 "0.625rem",
            }}
          >
            {cats.map((cat) => {
              // Locale-aware name: use English name when available and locale is EN
              const catName = locale === "en" && cat.nameEn ? cat.nameEn : cat.nameEl;
              return (
                <Link
                  key={cat.id}
                  href={`/services?category=${cat.id}`}
                  style={{
                    display:         "flex",
                    flexDirection:   "column",
                    alignItems:      "center",
                    gap:             "0.375rem",
                    padding:         "1rem 0.75rem",
                    backgroundColor: "var(--color-bg-elevated)",
                    border:          "1.5px solid var(--color-border)",
                    borderRadius:    "12px",
                    textDecoration:  "none",
                    color:           "var(--color-text)",
                    fontSize:        "0.85rem",
                    fontWeight:      500,
                    textAlign:       "center",
                    transition:      "border-color 0.15s, box-shadow 0.15s",
                  }}
                >
                  {pictures
                    ? <ObjectPicture name={cat.picture} size={72} />
                    : <CategoryLabel id={cat.id} size={24}>{null}</CategoryLabel>}
                  {catName}
                </Link>
              );
            })}
          </div>
        </section>
      ))}

      <MissingService />
    </div>
  );
}

// =============================================================
// MAIN PAGE (Server Component)
// =============================================================
export default async function ServicesPage({
  params,
  searchParams,
}: {
  params: PageParams;
  searchParams: PageSearchParams;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Translations for the page-level strings (sub-components call their own t()).
  // Must use getTranslations (awaitable) inside an async Server Component —
  // useTranslations is only valid in sync components (next-intl v4 rule).
  const t = await getTranslations("services");

  // ── 1. Parse URL params ──────────────────────────────────
  const p = await searchParams;

  /** Helper: read a single string from potentially-array params */
  function str(key: string): string {
    const v = p[key];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  }

  const categoryId  = str("category");
  const location    = str("location");
  const latRaw      = str("lat");
  const lngRaw      = str("lng");
  const minRating   = str("rating");
  const modeFilter  = str("mode");
  const reviewsOnly = str("reviews") === "1";
  const maxDistRaw  = str("distance");
  const availToday  = str("available") === "1";
  /** Free-text service name search (matches name_el OR name_en) */
  const serviceQ    = str("q").trim();

  let userLat     = latRaw ? parseFloat(latRaw) : null;
  let userLng     = lngRaw ? parseFloat(lngRaw) : null;
  // LocationAutocomplete sends 0,0 when Google could not resolve the place:
  // that is a point in the Atlantic, not a location.
  let hasLocation =
    Number.isFinite(userLat ?? NaN) && Number.isFinite(userLng ?? NaN) &&
    !(userLat === 0 && userLng === 0);
  // The areas and the village it stands for; a place typed without picking a
  // suggestion gets its coordinates here (lib/nearby.ts)
  const place = searchedPlace({ name: location, lat: hasLocation ? userLat : null, lng: hasLocation ? userLng : null, placeId: str("placeId") });
  if (location && place.point) { userLat = place.point.lat; userLng = place.point.lng; hasLocation = true; }
  /** Nobody can have chosen this village, so the closest come first */
  const unlisted = location ? place.village : null;
  const sortBy   = str("sort") || (unlisted ? "nearest" : "reviews");

  // Radius in km, or null for "any distance". A searched place always gets one
  // by default, otherwise "Αθήνα" would also list people from Thessaloniki.
  const maxKm: number | null =
    maxDistRaw === ANY_DISTANCE ? null : parseFloat(maxDistRaw) || DEFAULT_RADIUS_KM;

  // ── 2. No params → show browse mode ─────────────────────
  if (!categoryId && !location && !serviceQ) {
    return <BrowseMode pictures={(await getGraphics()).category3d} />;
  }

  // ── 3. Fetch professionals from Supabase ─────────────────
  const supabase = await createClient();

  // When a service-name query is present, first find the professional_ids
  // that have a matching service (name_el ILIKE %q% OR name_en ILIKE %q%).
  // We do two separate .ilike() calls and union the IDs in JS because
  // PostgREST doesn't support OR across different columns in a single call.
  let serviceMatchIds: string[] | null = null;
  if (serviceQ) {
    const named = (column: "name_el" | "name_en") => fetchAll((from, to) => supabase
      .from("professional_services")
      .select("professional_id")
      .ilike(column, `%${serviceQ}%`)
      .eq("active", true)
      .order("id")
      .range(from, to));
    const [elResult, enResult] = await Promise.all([named("name_el"), named("name_en")]);

    mustRead("services by name", elResult.error ?? enResult.error);

    const ids = new Set<string>();
    for (const row of elResult.data) ids.add(row.professional_id);
    for (const row of enResult.data) ids.add(row.professional_id);
    serviceMatchIds = [...ids];
  }

  // The same text can be the name of a trade, however it is typed
  // ("ydravlikos"). A certain match also lists everyone of that trade; a
  // guess, or two trades that fit, are only offered as links (DidYouMean).
  const categories  = await getCategories();
  const meant       = findServices(serviceQ, categories);
  const meantId     = meant.sure ? meant.ids[0] : "";
  const maybeIds    = meant.sure ? [] : meant.ids.filter((id) => id !== categoryId).slice(0, 4);

  // ── Subscription expiry filter ───────────────────────────
  // Professionals whose free or paid period, plus the days of grace, is
  // over. The function returns only ids: subscriptions are private.
  const { data: expiredIds, error: expiredError } = await supabase.rpc("expired_professional_ids", undefined, { get: true }); // GET: a read, tried again when it fails
  mustRead("expired professionals", expiredError);
  const expiredProIds = (expiredIds ?? []) as string[];

  // ── Areas chosen by the professionals (lib/areas.ts) ─────
  // Whoever chose the searched area is listed even when their base is
  // outside the radius, so they are looked up by area first.
  const placeAreas = location && maxKm !== null ? place.areas : [];
  // Also those who go close to it: how close is a setting of the admin
  const lookNear = location !== "" && maxKm !== null && place.point !== null;
  const [{ data: setting }, { data: added, error: addedError }] = !lookNear ? [{ data: null }, { data: [], error: null }] : await Promise.all([
    supabase.from("platform_settings").select("value").eq("key", NEAR_SETTING).maybeSingle(),
    supabase.from("service_areas").select("id").like("id", "gn-%"), // villages the admin added
  ]);
  mustRead("villages the admin added", addedError);
  const nearKm    = lookNear ? nearLimit(setting?.value) : 0;
  const askedIds  = [...new Set([...placeAreas, ...(nearKm > 0 ? idsWithin(place.point!, nearKm, (added ?? []).map((a) => a.id as string)) : [])])];
  const isMissing = unlisted !== null && !(added ?? []).some((a) => a.id === unlisted.id);
  const { data: chosenHere, error: chosenError } = askedIds.length === 0 ? { data: [], error: null } : await fetchAll((from, to) => supabase
    .from("professional_areas")
    .select("professional_id")
    .in("area_id", askedIds)
    .order("professional_id").order("area_id")
    .range(from, to));
  mustRead("who chose the areas", chosenError);
  const servingIds = [...new Set(chosenHere.map((row) => row.professional_id as string))];

  // Filters shared by every batch of up to 1000 rows, see fetchAll
  const buildQuery = () => {
    let query = supabase
      .from("professionals")
      .select(
        "id, slug, first_name, last_name, avatar_url, category_id, category_ids, tier, city, lat, lng, " +
        "rating, review_count, created_at, price_text, booking_mode, booking_enabled, " + `${FACTS_EMBED}, ` +
        "vacation_start, vacation_end, professional_areas(area_id)",
      )
      .eq("status",           "active")
      .eq("profile_complete", true)
      .is("deleted_at",       null);

    // Exclude pros with an expired paid subscription
    if (expiredProIds.length > 0 && expiredProIds.length <= MAX_IDS_IN_URL) {
      query = query.not("id", "in", `(${expiredProIds.join(",")})`);
    }

    // ── DB-level filters (before TypeScript post-processing) ──
    if (categoryId) {
      query = query.contains("category_ids", [categoryId]);
    }

    // When a service text search was performed, limit to matching professionals.
    // An empty array means no professionals have that service name — return nothing.
    if (serviceMatchIds !== null) {
      if (meantId) {
        // A long list of ids does not fit in the request: then read all and compare below
        if (serviceMatchIds.length <= MAX_IDS_IN_URL) {
          query = query.or(doesTrade(meantId) + (serviceMatchIds.length > 0 ? `,id.in.(${serviceMatchIds.join(",")})` : ""));
        }
      } else if (serviceMatchIds.length === 0) {
        query = query.in("id", ["00000000-0000-0000-0000-000000000000"]); // guaranteed empty
      } else if (serviceMatchIds.length <= MAX_IDS_IN_URL) {
        query = query.in("id", serviceMatchIds);
      }
    }

    if (minRating) {
      query = query.gte("rating", parseFloat(minRating));
    }

    if (modeFilter) {
      // "full" booking mode is labeled "Online" in the UI
      query = query.eq("booking_mode", modeFilter);
    }

    if (reviewsOnly) {
      query = query.gt("review_count", 0);
    }

    // Default sort at DB level (nearest / price are handled in JS)
    if (sortBy === "rating") {
      query = query.order("rating",       { ascending: false });
    } else {
      // Our own order: fair stars and a small push for the active (migration 152)
      query = query.order("list_score", { ascending: false }).order("review_count", { ascending: false });
    }

    // Read only people who can actually match: a rectangle around
    // the place, those without coordinates (compared by city name below) and
    // those who chose the area. Too many of the last: read all, filter below.
    if (hasLocation && maxKm !== null && servingIds.length <= MAX_IDS_IN_URL) {
      const box = boundingBox(userLat!, userLng!, maxKm);
      query = query.or(
        "lat.is.null,lng.is.null," +
        (servingIds.length > 0 ? `id.in.(${servingIds.join(",")}),` : "") +
        `and(lat.gte.${box.minLat},lat.lte.${box.maxLat},lng.gte.${box.minLng},lng.lte.${box.maxLng})`,
      );
    }

    return query.order("id"); // a fixed order between equals, so that batches and pages do not overlap
  };

  const { data: rawData, error } = await fetchAll((from, to) => buildQuery().range(from, to));

  // An unread list must not look like "nobody found"
  mustRead("professionals of the search", error);

  // ── 4. TypeScript post-processing ────────────────────────
  const today = nowInGreece().date;

  // Cast because Supabase can't infer row shape from a complex string select
  let typedData = rawData as unknown as DbProfessional[];

  // Long lists of ids do not fit in a request, so they are compared here instead
  if (serviceMatchIds && serviceMatchIds.length > MAX_IDS_IN_URL) {
    const wanted = new Set(serviceMatchIds);
    typedData = typedData.filter((p) => wanted.has(p.id) || p.category_ids.includes(meantId!));
  }
  if (expiredProIds.length > MAX_IDS_IN_URL) {
    const expired = new Set(expiredProIds);
    typedData = typedData.filter((p) => !expired.has(p.id));
  }

  // Only online booking has a calendar to look at
  const open = await openToday(supabase);
  const isOpen = (pro: DbProfessional) => pro.booking_mode === "full" && open.has(pro.id);

  let results: ProfessionalWithDistance[] = typedData
    .filter((pro) => !isOnVacation(pro, today))
    .map((pro) => ({
      ...pro,
      distanceKm:
        hasLocation && pro.lat !== null && pro.lng !== null
          ? kmBetween(userLat!, userLng!, pro.lat, pro.lng)
          : null,
      parsedPrice: parsePrice(pro.price_text),
      foundAs:     tradeOf(pro.category_ids, categoryId || meantId),
      openToday:   isOpen(pro),
    }));

  // ── Place filter (JS level — DB has no PostGIS) ───────────
  // The areas a professional chose decide; without an answer from them, the
  // distance of their base. Without coordinates we can only compare city names.
  // A distance picked by the customer always counts: they may want to go there.
  if (location && maxKm !== null) {
    const pickedDistance = maxDistRaw !== "";
    results = results.flatMap((p): ProfessionalWithDistance[] => {
      const chosen = (p.professional_areas ?? []).map((a) => a.area_id);
      const inside = p.distanceKm !== null ? p.distanceKm <= maxKm : isSamePlace(p.city, location);
      const serves = servesPlace(chosen, placeAreas);
      if (serves || (serves === null && (chosen.length === 0 || !place.point))) {
        return inside || (serves && !pickedDistance) ? [{ ...p, comesHere: !inside }] : [];
      }
      // They chose other places: do they go close to this one?
      if (pickedDistance && !inside) return [];
      // Nobody could choose a place outside our list, so there the base counts as well
      if ((unlisted || placeAreas.length === 0) && p.distanceKm !== null && p.distanceKm <= nearKm) return [{ ...p, near: null }];
      const near = nearKm > 0 && place.point ? closestChosen(chosen, place.point) : null;
      return near && near.km <= nearKm ? [{ ...p, near }] : [];
    });
  }

  // ── Works today filter ───────────────────────────────────
  if (availToday) results = results.filter((p) => p.openToday);

  // ── JS sorts ─────────────────────────────────────────────
  if (sortBy === "price") {
    results.sort(
      (a, b) => (a.parsedPrice ?? Infinity) - (b.parsedPrice ?? Infinity),
    );
  } else if (sortBy === "nearest" && hasLocation) {
    const km = (p: ProfessionalWithDistance) => p.near?.km ?? p.distanceKm ?? Infinity;
    results.sort((a, b) => km(a) - km(b));
  }

  // ── A place for new members (lib/new-members.ts) ─────────
  // Only in our own order, not in one that the visitor asked for
  const ownOrder = sortBy !== "price" && sortBy !== "rating" && !(sortBy === "nearest" && hasLocation);

  // Whoever comes here goes before whoever only goes close. In a village
  // outside our list there is one group, by distance; elsewhere those nearby
  // are a second one, and only while few come here.
  if (unlisted) {
    const choseIt = (p: ProfessionalWithDistance) => (p.professional_areas ?? []).some((a) => a.area_id === unlisted.id);
    results = [...results.filter(choseIt), ...results.filter((p) => !choseIt(p))];
  } else {
    const coming = results.filter((p) => !p.near);
    const here = ownOrder ? withNewMembers(coming, await newMemberEvery()) : coming;
    const close = here.length < ENOUGH ? results.filter((p) => p.near).sort((a, b) => a.near!.km - b.near!.km) : [];
    results = [...here, ...close];
  }
  /** The first one of the second group, where its heading stands */
  const firstNear = unlisted ? undefined : results.find((p) => p.near)?.id;

  const pages = Math.ceil(results.length / PER_PAGE);
  const page  = currentPage(str("page"), pages);
  const shown = results.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  /** The same search with a service chosen instead of the typed text */
  const categoryHref = (id: string) => {
    const q = new URLSearchParams();
    for (const key of Object.keys(p)) if (!["page", "q", "category"].includes(key) && str(key)) q.set(key, str(key));
    q.set("category", id);
    return `/services?${q}`;
  };
  /** The same search in one of the villages that share the typed name */
  const placeHref = (v: { id: string; name: string; where: string; lat: number; lng: number }) => {
    const q = new URLSearchParams();
    for (const key of Object.keys(p)) if (key !== "page" && str(key)) q.set(key, str(key));
    for (const [key, value] of Object.entries({ location: fullName(v), placeId: v.id, lat: v.lat, lng: v.lng })) q.set(key, String(value));
    return `/services?${q}`;
  };
  /** This search on another page */
  const pageHref = (n: number) => {
    const q = new URLSearchParams();
    for (const key of Object.keys(p)) if (key !== "page" && str(key)) q.set(key, str(key));
    if (n > 1) q.set("page", String(n));
    return `/services?${q}`;
  };

  // ── 5. Nearby professionals for zero-results state ───────
  // When the main results are empty, fetch professionals in the same
  // category from anywhere in Greece and sort by distance (PRD §9).
  let nearbyPros: ProfessionalWithDistance[] = [];

  if (results.length === 0 && categoryId && hasLocation) {
    // Everybody in the rectangle around the place: a limit would cut off those without reviews
    const box = boundingBox(userLat!, userLng!, NEARBY_KM);
    const { data: nearby } = await fetchAll((from, to) => supabase
      .from("professionals")
      .select(
        "id, slug, first_name, last_name, avatar_url, category_id, category_ids, tier, city, lat, lng, " +
        "rating, review_count, created_at, price_text, booking_mode, booking_enabled, " + `${FACTS_EMBED}, ` +
        "vacation_start, vacation_end",
      )
      .eq("status",           "active")
      .eq("profile_complete", true)
      .is("deleted_at",       null)
      .contains("category_ids", [categoryId])
      .gte("lat", box.minLat).lte("lat", box.maxLat)
      .gte("lng", box.minLng).lte("lng", box.maxLng)
      .order("id")
      .range(from, to));

    nearbyPros = ((nearby ?? []) as unknown as DbProfessional[])
      .filter((pro) => !isOnVacation(pro, today))
      .map((pro) => ({
        ...pro,
        distanceKm:
          pro.lat !== null && pro.lng !== null
            ? kmBetween(userLat!, userLng!, pro.lat, pro.lng)
            : null,
        parsedPrice: parsePrice(pro.price_text),
        foundAs:     tradeOf(pro.category_ids, categoryId),
        openToday:   isOpen(pro),
      }))
      // Unknown distance is not "nearby"
      .filter((p) => p.distanceKm !== null && p.distanceKm <= NEARBY_KM && !expiredProIds.includes(p.id))
      .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }

  // ── 6. Derive display strings ─────────────────────────────
  const cat       = findCategory(categories, categoryId || meantId);
  // Locale-aware category name (English name when available in EN locale)
  const catNameEl = cat?.nameEl ?? t("professionals");
  const catDispName = locale === "en" && cat?.nameEn ? cat.nameEn : catNameEl;
  // The large 3D object of the category, unless the admin has switched it off
  const headerObject = cat && (await getGraphics()).category3d ? cat.picture : undefined;
  const pageTitle = location
    ? t("catInLocation", { catName: catDispName, location: placeName(location, locale) })
    : cat
      ? catDispName
      : t("searchResults");

  // ── 7. Render ─────────────────────────────────────────────
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-light)",
        minHeight:       "100vh",
      }}
    >
      {/* For the statistics of the admin. With a text search the result says nothing about the service */}
      {!serviceQ && (
        <SearchCounter category={categoryId} place={location} lat={hasLocation ? userLat : null} lng={hasLocation ? userLng : null}
          found={results.length} foundReal={results.filter((r) => !isDemoProfessional(r.id)).length} />
      )}

      {/* ── Page header ── */}
      <div
        style={{
          backgroundColor: headerObject ? "var(--color-primary-bg)" : "var(--color-bg-elevated)",
          borderBottom:    "1px solid var(--color-border)",
          padding:         headerObject ? "0.75rem 1.5rem" : "1.25rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "1200px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
         <div style={{ minWidth: 0 }}>
          {/* Breadcrumb — uses t() keys already present in the services namespace */}
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: "0 0 0.375rem" }}>
            <Link href="/" style={{ display: "inline-block", padding: "0.25rem 0", color: "inherit", textDecoration: "none" }}>{t("breadcrumbHome")}</Link>
            {" / "}
            <Link href="/services" style={{ display: "inline-block", padding: "0.25rem 0", color: "inherit", textDecoration: "none" }}>{t("breadcrumbServices")}</Link>
            {cat && (
              <>
                {" / "}
                <span style={{ color: "var(--color-text)" }}>{catDispName}</span>
              </>
            )}
          </p>

          <h1
            style={{
              fontSize:   "clamp(1.25rem, 3.5vw, 1.75rem)",
              fontWeight: 800,
              color:      "var(--color-text)",
              margin:     0,
            }}
          >
            {cat && !headerObject ? <CategoryLabel id={cat.id} size={24}>{pageTitle}</CategoryLabel> : pageTitle}
          </h1>

          {results.length > 0 && (
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0" }}>
              {t("professionalsCount", { count: results.length })}
              {location && ` · ${placeName(location, locale)}`}
            </p>
          )}
         </div>
         {headerObject && <CategoryObject key={headerObject} name={headerObject} />}
        </div>
      </div>

      {/* No place yet: ask for it before the list of all Greece. The list stays below for whoever wants it */}
      {!location && !hasLocation && results.length > 0 && <AskPlace />}

      {/* ── Two-column layout ── */}
      {/* Stacked on phones: side by side, the filter button squeezed the cards off-screen */}
      <div
        className="flex flex-col md:flex-row md:items-start md:gap-8"
        style={{
          maxWidth: "1200px",
          margin:   "0 auto",
          padding:  "1.5rem 1.5rem 3rem",
        }}
      >
        {/* ── Left: Filter sidebar (client) ── */}
        <FiltersBar hasLocation={hasLocation} serviceQ={serviceQ} />

        {/* ── Right: Results ── */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {maybeIds.length > 0 && (
            <DidYouMean
              label={t("didYouMean")}
              options={maybeIds.flatMap((id) => findCategory(categories, id) ?? []).map((c) => ({
                id: c.id, name: locale === "en" ? c.nameEn : c.nameEl, href: categoryHref(c.id),
              }))}
            />
          )}
          {place.several.length > 1 && (
            <DidYouMean
              label={t("whichPlace")}
              options={place.several.map((v) => ({ id: v.id, name: placeName(fullName(v), locale), href: placeHref(v) }))}
            />
          )}
          {isMissing && <MissingPlace id={unlisted.id} name={placeName(unlisted.name, locale)} />}
          {results.length > 0 ? (
            <>
              {/* Sort bar */}
              <div
                style={{
                  display:        "flex",
                  justifyContent: "space-between",
                  alignItems:     "center",
                  marginBottom:   "1.25rem",
                  flexWrap:       "wrap",
                  gap:            "0.5rem",
                }}
              >
                <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
                  {t("resultsCount", { count: results.length })}
                </p>
                <SortSelect hasLocation={hasLocation} byDefault={unlisted ? "nearest" : "reviews"} />
              </div>

              {/* Professional cards grid */}
              <div
                style={{
                  display:             "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))",
                  gap:                 "1rem",
                }}
              >
                {shown.map((pro) => (
                  <React.Fragment key={pro.id}>
                    {pro.id === firstNear && (
                      <div style={{ gridColumn: "1 / -1", marginTop: results[0].near ? 0 : "0.75rem" }}>
                        <h2 style={{ margin: 0, fontSize: "1.0625rem", fontWeight: 700, color: "var(--color-text)" }}>{t("nearTitle")}</h2>
                        <p style={{ margin: "0.25rem 0 0", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>{t("nearSub")}</p>
                      </div>
                    )}
                    <ProfessionalCard pro={pro} place={place.id} />
                  </React.Fragment>
                ))}
              </div>
              <Pager
                page={page}
                pages={pages}
                href={pageHref}
                labels={{ previous: t("pagePrevious"), next: t("pageNext"), status: t("pageStatus", { page, pages }), nav: t("pageNav") }}
              />
            </>
          ) : (
            /* Zero results — pass locale-aware name */
            <ZeroResults
              categoryName={catDispName}
              categoryId={categoryId}
              location={location}
              place={place.id}
              lat={hasLocation ? userLat : null}
              lng={hasLocation ? userLng : null}
              nearbyPros={nearbyPros}
            />
          )}
        </div>
      </div>
    </div>
  );
}
