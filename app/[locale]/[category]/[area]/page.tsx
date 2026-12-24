// =============================================================
// app/[locale]/[category]/[area]/page.tsx
// =============================================================
// Landing pages: one page per category × place. A place is a city
// (a region of lib/constants.ts) or one of its neighbourhoods.
//
// URL examples:
//   /plumber/kavala             → Υδραυλικός – Καβάλα (city)
//   /house-cleaning/kalamaria   → Καθαρισμός Σπιτιού – Καλαμαριά
//   /en/electrician/attiki      → Electrician – Attica
//
// These pages are:
//   • Listed in search engines only by the rule in lib/areaPages.ts
//     (the same rule fills app/sitemap.ts)
//   • Rich with Schema.org LocalBusiness structured data
//   • Mobile-first, matching the rest of the site's design
//
// Content:
//   1. Breadcrumbs
//   2. Hero H1 + description
//   3. Professionals grid (filtered by category + region)
//   4. Related areas section
//   5. CTA to register as professional
//   6. Schema.org JSON-LD
// =============================================================

import { placeName } from "@/lib/places";
import { jsonLdText } from "@/lib/json-ld";
import { pageMetadata, pageUrl } from "@/lib/seo";
import ObjectPicture from "@/components/three/ObjectPicture";
import CategoryLabel from "@/components/ui/CategoryLabel";
import DemoLabel from "@/components/ui/DemoLabel";
import { ModeLabel } from "@/components/ui/ServiceIcons";
import React, { use }                            from "react";
import { notFound }                     from "next/navigation";
import type { Metadata }                from "next";
import { MapPin, UserCircle2, ArrowRight } from "lucide-react";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { useTranslations, useLocale }   from "next-intl";
import { Link }                         from "@/i18n/navigation";

import { createClient }                 from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { findCategory } from "@/lib/categories";
import { profileHref } from "@/lib/trades";
import AlsoDoes from "@/components/ui/AlsoDoes";
import { getCategories } from "@/lib/categories-server";
import type { Category }                from "@/lib/constants";
import { CITY_PLACES, findPlace, isListed, nearbyPlaces, placeAreaIds, regionFilter, type Place } from "@/lib/areaPages";
import Button                           from "@/components/ui/Button";
import { isDemoProfessional, NOT_DEMO_FILTER } from "@/lib/demo";
import CategoryObject                   from "@/components/three/CategoryObject";
import { getGraphics }                  from "@/lib/graphics-server";
import { formatter } from "@/lib/format";
import Rating from "@/components/ui/Rating";
import { newMemberEvery, newSince, withNewMembers } from "@/lib/new-members";

// ── Next.js 16: params are a Promise ─────────────────────────
type PageParams = Promise<{ locale: string; category: string; area: string }>;

// ── DB row shape ───────────────────────────────────────────────
interface DbProfessional {
  id:              string;
  slug:            string | null;
  first_name:      string;
  last_name:       string;
  avatar_url:      string | null;
  category_id:     string;
  /** Every trade, the main one first */
  category_ids:    string[];
  city:            string | null;
  rating:          number;
  review_count:    number;
  /** Our own order, the same as in the search (migration 152) */
  list_score:      number;
  created_at:      string;
  price_text:      string | null;
  booking_mode:    "contact" | "date" | "full";
  booking_enabled: boolean;
  vacation_start:  string | null;
  vacation_end:    string | null;
}

// ── Helpers ────────────────────────────────────────────────────

/**
 * How many real professionals of this category serve the place: decides
 * whether the page is listed. The same two groups as in the page below.
 */
async function countRealPros(categoryId: string, place: Place): Promise<number> {
  const supabase = await createClient();
  const real = (columns: string) => supabase
    .from("professionals")
    .select(columns, { count: "exact", head: true })
    .contains("category_ids", [categoryId])
    .eq("status", "active")
    .eq("profile_complete", true)
    .is("deleted_at", null)
    .or(NOT_DEMO_FILTER);
  const [chosen, inRegion] = await Promise.all([
    real("id, professional_areas!inner(area_id)").in("professional_areas.area_id", placeAreaIds(place)),
    real("id, professional_areas(area_id)").is("professional_areas", null).or(regionFilter(place.region)),
  ]);
  // Without an answer the page would tell Google not to list it
  mustRead("real professionals of the place", chosen.error ?? inRegion.error);
  return (chosen.count ?? 0) + (inRegion.count ?? 0);
}

// ── Professional card (same style as /services) ───────────────
function ProfessionalCard({ pro, trade }: { pro: DbProfessional; /** The one this page is about */ trade: string }) {
  const locale  = useLocale();
  const en      = locale === "en";
  const cat     = findCategory(use(getCategories()), trade);
  const catName = locale === "en" && cat?.nameEn ? cat.nameEn : cat?.nameEl;
  const href    = profileHref(pro, trade);

  const MODE_META: Record<string, { color: string; label: string }> = {
    contact: { color: "var(--color-neutral-text)",              label: en ? "Phone"          : "Τηλέφωνο" },
    date:    { color: "var(--color-primary-text)", label: en ? "Appointment"    : "Ραντεβού" },
    full:    { color: "var(--color-success-text)",              label: en ? "Online booking" : "Online κράτηση" },
  };
  const modeMeta = MODE_META[pro.booking_mode] ?? MODE_META.contact;

  return (
    <Link
      href={href}
      style={{
        display:         "flex",
        flexDirection:   "column",
        backgroundColor: "var(--color-bg-elevated)",
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "14px",
        overflow:        "hidden",
        textDecoration:  "none",
        color:           "inherit",
        transition:      "box-shadow 0.15s, border-color 0.15s",
      }}
    >
      {/* Top accent strip */}
      <div style={{ height: "4px", backgroundColor: "var(--color-primary-fill)" }} />

      {/* Search engines may not quote made-up people */}
      <div data-nosnippet={isDemoProfessional(pro.id) || undefined} style={{ padding: "1.125rem" }}>
        {/* Avatar + name row */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: "0.875rem", marginBottom: "0.875rem" }}>
          {pro.avatar_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={pro.avatar_url}
              alt={`${pro.first_name} ${pro.last_name}`}
              style={{ width: "56px", height: "56px", borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: "2px solid var(--color-border)" }}
            />
          ) : (
            <div
              style={{
                width: "56px", height: "56px", borderRadius: "50%",
                backgroundColor: "var(--color-primary-bg)", display: "flex",
                alignItems: "center", justifyContent: "center", flexShrink: 0,
                border: "2px solid var(--color-border)",
              }}
            >
              <UserCircle2 size={32} style={{ color: "var(--color-primary-text)" }} />
            </div>
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontWeight: 700, fontSize: "1rem", color: "var(--color-text)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.1rem 0.4rem" }}>
              <span style={{ maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pro.first_name} {pro.last_name}</span>
              <DemoLabel id={pro.id} />
            </p>
            {catName && (
              <p style={{ margin: "0.2rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                <CategoryLabel id={cat?.id}>{catName}</CategoryLabel>
              </p>
            )}
            <AlsoDoes trades={pro.category_ids} except={trade} />
            {pro.city && (
              <p style={{ display: "flex", alignItems: "center", gap: "0.2rem", margin: "0.2rem 0 0", fontSize: "0.775rem", color: "var(--color-text-muted)" }}>
                <MapPin size={11} />
                {placeName(pro.city, locale)}
              </p>
            )}
          </div>
        </div>

        {/* Rating row */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.875rem" }}>
          <Rating rating={pro.rating} count={pro.review_count} joined={pro.created_at} />
        </div>

        {/* Badges */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem" }}>
          <span
            style={{
              display: "inline-flex", alignItems: "center", gap: "0.25rem",
              backgroundColor: "var(--color-bg-light)", border: "1px solid var(--color-border)",
              borderRadius: "6px", padding: "0.2rem 0.5rem", fontSize: "0.75rem",
              color: modeMeta.color, fontWeight: 500,
            }}
          >
            <ModeLabel mode={pro.booking_mode}>{modeMeta.label}</ModeLabel>
          </span>
          {pro.price_text && (
            <span
              style={{
                display: "inline-flex", alignItems: "center",
                backgroundColor: "var(--color-bg-light)", border: "1px solid var(--color-border)",
                borderRadius: "6px", padding: "0.2rem 0.5rem", fontSize: "0.75rem",
                color: "var(--color-text)", fontWeight: 500,
              }}
            >
              {pro.price_text}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

// ── Metadata ───────────────────────────────────────────────────
export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale, category: categoryId, area: areaId } = await params;

  const cat    = findCategory(await getCategories(), categoryId);
  const place  = findPlace(areaId);
  if (!cat || !place) return {};

  const catName  = locale === "en" && cat.nameEn ? cat.nameEn : cat.nameEl;
  const areaName = locale === "en" ? place.nameEn : place.nameEl;
  const listed   = isListed(place, await countRealPros(categoryId, place));

  // NOTE: layout.tsx template appends "| Trustia.gr" automatically.
  // Do NOT add it manually here or it will appear twice.
  const title       = `${catName} – ${areaName}`;
  const description = locale === "en"
    ? `${catName} in ${areaName}: compare professionals by customer reviews, call or book online on Trustia.gr. No commission.`
    : `${catName}, ${areaName}: σύγκρινε επαγγελματίες από τις κριτικές πελατών, κάλεσε ή κλείσε ραντεβού στο Trustia.gr. Μηδέν προμήθεια.`;

  // Visitors can open every page; search engines list only the useful ones
  return pageMetadata({ locale, path: `/${categoryId}/${areaId}`, title, description, index: listed });
}

// ── Static params — the city pages; any other place is made on demand ─
export async function generateStaticParams() {
  const categories = await getCategories();
  return ["el", "en"].flatMap((locale) => categories.flatMap((cat) =>
    CITY_PLACES.map((place) => ({ locale, category: cat.id, area: place.id }))));
}

/** Cards on one page. The rest are one click away in the search */
const SHOWN = 24;

// ── Page component ─────────────────────────────────────────────
export default async function SeoLandingPage({ params }: { params: PageParams }) {
  const { locale, category: categoryId, area: areaId } = await params;

  // Enable static rendering for this locale
  setRequestLocale(locale);

  // Validate both parts of the address
  const cat   = findCategory(await getCategories(), categoryId);
  const place = findPlace(areaId);
  if (!cat || !place) notFound();

  const { region } = place;
  const { category3d: show3d } = await getGraphics();
  const isEn       = locale === "en";
  const catName     = isEn && cat.nameEn ? cat.nameEn : cat.nameEl;
  const areaName    = isEn ? place.nameEn : place.nameEl;
  const regionName  = isEn ? region.nameEn : region.name;
  // "Καλαμαριά, Θεσσαλονίκη", but only "Καβάλα" for the city itself
  const fullPlace   = place.isCity ? areaName : `${areaName}, ${regionName}`;

  // ── DB: fetch professionals for this category + region ──────
  const supabase = await createClient();

  // Whoever chose this area (or any area of this city) in the dashboard, and those of the region who
  // chose no areas (lib/areas.ts). When there are none the page says so,
  // instead of listing people from the other end of the country.
  let professionals: DbProfessional[] = [];

  {
    const columns = "id, slug, first_name, last_name, avatar_url, category_id, category_ids, city, rating, review_count, list_score, created_at, price_text, booking_mode, booking_enabled, vacation_start, vacation_end";
    const chosen = () => supabase
      .from("professionals")
      .select(`${columns}, professional_areas!inner(area_id)`)
      .in("professional_areas.area_id", placeAreaIds(place))
      .contains("category_ids", [categoryId])
      .eq("status", "active")
      .eq("profile_complete", true)
      .is("deleted_at", null);
    const inRegion = () => supabase
      .from("professionals")
      .select(`${columns}, professional_areas(area_id)`)
      .contains("category_ids", [categoryId])
      .eq("status", "active")
      .eq("profile_complete", true)
      .is("deleted_at", null)
      .is("professional_areas", null) // chose no areas
      .or(regionFilter(region));
    // The first of our own order, and separately the new members, who would never be among the first 24
    const best  = { ascending: false }, since = newSince().toISOString();
    const lists = await Promise.all([
      chosen().order("list_score", best).order("review_count", best).limit(SHOWN),
      inRegion().order("list_score", best).order("review_count", best).limit(SHOWN),
      chosen().eq("review_count", 0).gte("created_at", since).order("created_at", best).limit(SHOWN),
      inRegion().eq("review_count", 0).gte("created_at", since).order("created_at", best).limit(SHOWN),
    ]);
    mustRead("professionals of the place", lists.find((l) => l.error)?.error ?? null);

    // As in the search: not those on vacation, nor those whose subscription has ended
    const { data: ended } = await supabase.rpc("expired_professional_ids");
    const gone = new Set((ended ?? []) as string[]);
    const now  = new Date();
    const away = (p: DbProfessional) =>
      !!p.vacation_start && !!p.vacation_end && now >= new Date(p.vacation_start) && now <= new Date(p.vacation_end);

    const people = new Map((lists.flatMap((l) => l.data ?? []) as DbProfessional[])
      .filter((p) => !gone.has(p.id) && !away(p)).map((p) => [p.id, p]));
    professionals = withNewMembers(
      [...people.values()].sort((a, b) => b.list_score - a.list_score || b.review_count - a.review_count),
      await newMemberEvery(),
    ).slice(0, SHOWN);
  }

  // ── Sibling areas (for "Other areas" section) ─────────────
  const siblingAreas = nearbyPlaces(place).slice(0, 8);

  // ── Related categories (same tier) ─────────────────────────
  const relatedCats = (await getCategories())
    .filter((c) => c.tier === cat.tier && c.id !== cat.id)
    .slice(0, 6);

  // ── Schema.org JSON-LD ────────────────────────────────────
  // ItemList of LocalBusiness entries, one per professional.
  // Made-up test profiles are on the page, but not in the data for search engines.
  const listedPros = professionals.filter((pro) => !isDemoProfessional(pro.id));
  const schemaJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": `${catName} – ${areaName}`,
    "description": isEn
      ? `${catName} in ${fullPlace}: professionals`
      : `Επαγγελματίες: ${catName}, ${fullPlace}`,
    "url": pageUrl(locale, `/${categoryId}/${areaId}`),
    "numberOfItems": listedPros.length,
    "itemListElement": listedPros.slice(0, 10).map((pro, idx) => ({
      "@type": "ListItem",
      "position": idx + 1,
      "item": {
        "@type": "LocalBusiness",
        "name": `${pro.first_name} ${pro.last_name}`,
        "url": pageUrl(locale, pro.slug ? `/professional/${pro.slug}` : "/"),
        "address": {
          "@type": "PostalAddress",
          "addressLocality": pro.city ? placeName(pro.city, locale) : regionName,
          "addressCountry": "GR",
        },
        ...(pro.rating > 0 && {
          "aggregateRating": {
            "@type": "AggregateRating",
            "ratingValue": pro.rating.toFixed(1),
            "reviewCount": pro.review_count,
            "bestRating": "5",
            "worstRating": "1",
          },
        }),
      },
    })),
  };

  // ── Breadcrumb JSON-LD ─────────────────────────────────────
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": isEn ? "Home" : "Αρχική",       "item": pageUrl(locale, "/") },
      { "@type": "ListItem", "position": 2, "name": isEn ? "Services" : "Υπηρεσίες", "item": pageUrl(locale, "/services") },
      { "@type": "ListItem", "position": 3, "name": catName,                          "item": pageUrl(locale, `/services?category=${categoryId}`) },
      { "@type": "ListItem", "position": 4, "name": areaName,                         "item": pageUrl(locale, `/${categoryId}/${areaId}`) },
    ],
  };

  return (
    <>
      {/* ── Schema.org structured data ───────────────────── */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdText(schemaJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdText(breadcrumbJsonLd) }}
      />

      <div
        style={{
          maxWidth:     "1200px",
          margin:       "0 auto",
          padding:      "1.5rem 1rem 4rem",
        }}
      >
        {/* ── Breadcrumbs ──────────────────────────────────── */}
        <nav
          aria-label="Breadcrumb"
          style={{
            display:      "flex",
            alignItems:   "center",
            gap:          "0.375rem",
            fontSize:     "0.8125rem",
            color:        "var(--color-text-muted)",
            marginBottom: "1.5rem",
            flexWrap:     "wrap",
          }}
        >
          <Link href="/" style={{ padding: "0.25rem 0", color: "var(--color-primary-text)", textDecoration: "none" }}>
            {isEn ? "Home" : "Αρχική"}
          </Link>
          <span>›</span>
          <Link href="/services" style={{ padding: "0.25rem 0", color: "var(--color-primary-text)", textDecoration: "none" }}>
            {isEn ? "Services" : "Υπηρεσίες"}
          </Link>
          <span>›</span>
          <Link
            href={`/services?category=${categoryId}`}
            style={{ padding: "0.25rem 0", color: "var(--color-primary-text)", textDecoration: "none" }}
          >
            {catName}
          </Link>
          <span>›</span>
          <span style={{ color: "var(--color-text)" }}>{areaName}</span>
        </nav>

        {/* ── Hero section ────────────────────────────────── */}
        <div style={{ marginBottom: "2rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
         <div style={{ minWidth: 0 }}>
          {/* Category badge */}
          <div style={{ marginBottom: "0.75rem" }}>
            <span
              style={{
                display:         "inline-flex",
                alignItems:      "center",
                gap:             "0.375rem",
                backgroundColor: "var(--color-primary-bg)",
                color:           "var(--color-primary-text)",
                border:          "1px solid var(--color-primary)",
                borderRadius:    "999px",
                padding:         "0.2rem 0.875rem",
                fontSize:        "0.8125rem",
                fontWeight:      600,
              }}
            >
              <CategoryLabel id={cat.id}>{catName}</CategoryLabel>
            </span>
          </div>

          {/* H1 — main ranking signal */}
          <h1
            style={{
              fontSize:     "clamp(1.625rem, 4vw, 2.25rem)",
              fontWeight:   800,
              color:        "var(--color-text)",
              lineHeight:   1.25,
              marginBottom: "0.625rem",
            }}
          >
            {catName}
            {" "}
            <span style={{ color: "var(--color-primary-text)" }}>
              {isEn ? "in" : "–"} {areaName}
            </span>
          </h1>

          {/* Subtitle */}
          <p
            style={{
              fontSize:     "1rem",
              color:        "var(--color-text-muted)",
              lineHeight:   1.6,
              maxWidth:     "640px",
              marginBottom: "0.5rem",
            }}
          >
            {isEn
              ? `Professionals in and around ${fullPlace}. Read customer reviews, call or book directly. Zero commission.`
              : `Επαγγελματίες στην περιοχή: ${fullPlace}. Διάβασε κριτικές πελατών, κάλεσε ή κλείσε ραντεβού απευθείας. Μηδέν προμήθεια.`
            }
          </p>

          {/* Result count */}
          <p
            style={{
              fontSize:  "0.875rem",
              color:     "var(--color-text-muted)",
              fontStyle: "italic",
            }}
          >
            {professionals.length > 0
              ? formatter(isEn).count(professionals.length, ["επαγγελματίας", "επαγγελματίες"], ["professional", "professionals"])
              : isEn
                ? "No professionals registered yet in this area."
                : "Δεν υπάρχουν εγγεγραμμένοι επαγγελματίες ακόμα."
            }
          </p>
         </div>
         {show3d && <CategoryObject name={cat.picture} />}
        </div>

        {/* ── Professionals grid ───────────────────────────── */}
        {professionals.length > 0 ? (
          <div
            style={{
              display:             "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap:                 "1rem",
              marginBottom:        "3rem",
            }}
          >
            {professionals.map((pro) => (
              <ProfessionalCard key={pro.id} pro={pro} trade={categoryId} />
            ))}
          </div>
        ) : (
          // Zero-results state with pro recruitment CTA
          <div
            style={{
              textAlign:    "center",
              padding:      "3rem 1rem",
              marginBottom: "3rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="search" size={112} /></div>
            <h2
              style={{
                fontSize:     "1.25rem",
                fontWeight:   700,
                color:        "var(--color-text)",
                marginBottom: "0.5rem",
              }}
            >
              {isEn
                ? `${catName}: nobody in ${areaName} yet`
                : `Δεν υπάρχουν ακόμα επαγγελματίες: ${catName}, ${areaName}`
              }
            </h2>
            <p
              style={{
                fontSize:   "0.9375rem",
                color:      "var(--color-text-muted)",
                maxWidth:   "460px",
                margin:     "0 auto 2rem",
                lineHeight: 1.6,
              }}
            >
              {isEn
                ? "Be the first professional to offer this service in this area."
                : "Γίνε ο πρώτος επαγγελματίας που προσφέρει αυτή την υπηρεσία στην περιοχή."
              }
            </p>
            <Link href="/register/professional">
              <Button variant="primary">
                {isEn ? "Register as Professional" : "Εγγραφή ως Επαγγελματίας"}
              </Button>
            </Link>
          </div>
        )}

        {/* ── Two-column info + CTA section ───────────────── */}
        <div
          style={{
            display:             "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap:                 "1.5rem",
            marginBottom:        "3rem",
          }}
        >
          {/* Why Trustia */}
          <div
            style={{
              backgroundColor: "var(--color-bg-light)",
              border:          "1px solid var(--color-border)",
              borderRadius:    "14px",
              padding:         "1.5rem",
            }}
          >
            <h2
              style={{
                fontSize:     "1.0625rem",
                fontWeight:   700,
                color:        "var(--color-text)",
                marginBottom: "0.875rem",
              }}
            >
              {isEn ? "Why look on Trustia?" : "Γιατί να ψάξεις στο Trustia;"}
            </h2>
            <ul
              style={{
                margin:     0,
                padding:    0,
                listStyle:  "none",
                display:    "flex",
                flexDirection: "column",
                gap:        "0.625rem",
              }}
            >
              {[
                isEn ? "✓ Every profile says what we checked" : "✓ Κάθε προφίλ γράφει τι ελέγξαμε",
                isEn ? "✓ Free for customers" : "✓ Δωρεάν για τον πελάτη",
                isEn ? "✓ Reviews from bookings carry their own mark" : "✓ Οι κριτικές από κράτηση έχουν ξεχωριστό σήμα",
                isEn ? "✓ Direct contact — no middleman" : "✓ Απευθείας επικοινωνία — χωρίς ενδιάμεσους",
                isEn ? "✓ Online booking or phone call" : "✓ Online κράτηση ή τηλεφωνική επικοινωνία",
              ].map((point, i) => (
                <li
                  key={i}
                  style={{
                    fontSize: "0.875rem",
                    color:    "var(--color-text)",
                    lineHeight: 1.5,
                  }}
                >
                  {point}
                </li>
              ))}
            </ul>
          </div>

          {/* Pro recruitment CTA */}
          <div
            style={{
              background:   "linear-gradient(135deg, var(--color-primary-fill) 0%, var(--color-primary-dark) 100%)",
              borderRadius: "14px",
              padding:      "1.5rem",
              color:        "#fff",
            }}
          >
            <h2
              style={{
                fontSize:     "1.0625rem",
                fontWeight:   700,
                marginBottom: "0.625rem",
              }}
            >
              {isEn
                ? `${catName}: is this what you do?`
                : `Είσαι επαγγελματίας ${catName.toLowerCase()};`
              }
            </h2>
            <p
              style={{
                fontSize:     "0.875rem",
                lineHeight:   1.6,
                marginBottom: "1.25rem",
              }}
            >
              {isEn
                ? `Join Trustia.gr and get new clients in ${areaName}. Flat monthly fee — zero commission.`
                : `Εγγράψου στο Trustia.gr και απόκτησε νέους πελάτες στην περιοχή σου (${areaName}). Σταθερή μηνιαία συνδρομή — μηδέν προμήθεια.`
              }
            </p>
            <Link href="/register/professional" style={{ textDecoration: "none" }}>
              <span
                style={{
                  display:         "inline-flex",
                  alignItems:      "center",
                  gap:             "0.375rem",
                  backgroundColor: "var(--color-bg-elevated)",
                  color:           "var(--color-primary-text)",
                  borderRadius:    "8px",
                  padding:         "0.625rem 1.25rem",
                  fontWeight:      700,
                  fontSize:        "0.9rem",
                  cursor:          "pointer",
                }}
              >
                {isEn ? "Get Started Free" : "Ξεκίνα Δωρεάν"}
                <ArrowRight size={16} />
              </span>
            </Link>
          </div>
        </div>

        {/* ── Related categories ───────────────────────────── */}
        {relatedCats.length > 0 && (
          <div style={{ marginBottom: "3rem" }}>
            <h2
              style={{
                fontSize:     "1.125rem",
                fontWeight:   700,
                color:        "var(--color-text)",
                marginBottom: "1rem",
              }}
            >
              {isEn ? "Related services" : "Σχετικές υπηρεσίες"}
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {relatedCats.map((rc) => {
                const rcName = isEn && rc.nameEn ? rc.nameEn : rc.nameEl;
                return (
                  <Link
                    key={rc.id}
                    href={`/${rc.id}/${areaId}`}
                    style={{
                      display:         "inline-flex",
                      alignItems:      "center",
                      gap:             "0.3rem",
                      backgroundColor: "var(--color-bg-light)",
                      border:          "1px solid var(--color-border)",
                      borderRadius:    "8px",
                      padding:         "0.4rem 0.875rem",
                      fontSize:        "0.8125rem",
                      color:           "var(--color-text)",
                      textDecoration:  "none",
                      fontWeight:      500,
                      transition:      "border-color 0.15s",
                    }}
                  >
                    <CategoryLabel id={rc.id}>{rcName}</CategoryLabel>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Other areas (same category, sibling areas) ──── */}
        {siblingAreas.length > 0 && (
          <div style={{ marginBottom: "3rem" }}>
            <h2
              style={{
                fontSize:     "1.125rem",
                fontWeight:   700,
                color:        "var(--color-text)",
                marginBottom: "0.5rem",
              }}
            >
              {isEn
                ? `${catName} in other areas of ${regionName}`
                : `${catName}: άλλες περιοχές (${regionName})`
              }
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {siblingAreas.map((sa) => (
                <Link
                  key={sa.id}
                  href={`/${categoryId}/${sa.id}`}
                  style={{
                    display:         "inline-flex",
                    alignItems:      "center",
                    gap:             "0.25rem",
                    backgroundColor: "var(--color-bg-light)",
                    border:          "1px solid var(--color-border)",
                    borderRadius:    "8px",
                    padding:         "0.4rem 0.875rem",
                    fontSize:        "0.8125rem",
                    color:           "var(--color-text)",
                    textDecoration:  "none",
                    fontWeight:      500,
                  }}
                >
                  <MapPin size={12} />
                  {isEn ? sa.nameEn : sa.nameEl}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ── Bottom internal linking — all areas ──────────── */}
        <div
          style={{
            borderTop:    "1px solid var(--color-border)",
            paddingTop:   "2rem",
          }}
        >
          <p
            style={{
              fontSize:     "0.8125rem",
              color:        "var(--color-text-muted)",
              lineHeight:   1.6,
            }}
          >
            {isEn
              ? `Trustia.gr connects customers with professionals across Greece. This page lists professionals (${catName}) for ${areaName} and nearby areas.`
              : `Το Trustia.gr συνδέει πελάτες με επαγγελματίες σε όλη την Ελλάδα. Εδώ βλέπεις την κατηγορία ${catName} για ${areaName} και τις γύρω περιοχές.`
            }
          </p>
        </div>
      </div>
    </>
  );
}
