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
//   1. The way back, title and one sentence
//   2. The names (components/services/NamePlate.tsx)
//   3. Nearby areas and other trades of the area
//   4. The way in for professionals
//   5. Schema.org JSON-LD
// =============================================================

import { placeName } from "@/lib/places";
import { jsonLdText } from "@/lib/json-ld";
import { pageMetadata, pageUrl } from "@/lib/seo";
import PageHead from "@/components/ui/PageHead";
import NamePlate from "@/components/services/NamePlate";
import { newestWords } from "@/lib/newest-reviews";
import { notFound }                     from "next/navigation";
import type { Metadata }                from "next";
import { ArrowRight }                   from "lucide-react";
import { setRequestLocale }             from "next-intl/server";
import { Link }                         from "@/i18n/navigation";

import { createClient }                 from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import { CITY_PLACES, findPlace, isListed, nearbyPlaces, placeAreaIds, regionFilter, type Place } from "@/lib/areaPages";
import Button                           from "@/components/ui/Button";
import { isDemoProfessional, NOT_DEMO_FILTER } from "@/lib/demo";
import { getGraphics }                  from "@/lib/graphics-server";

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
  city:            string | null;
  rating:          number;
  review_count:    number;
  price_text:      string | null;
  booking_mode:    "contact" | "date" | "full";
  booking_enabled: boolean;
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
    .eq("category_id", categoryId)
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
    const columns = "id, slug, first_name, last_name, avatar_url, category_id, city, rating, review_count, price_text, booking_mode, booking_enabled";
    const [chosen, inRegion] = await Promise.all([
      supabase
        .from("professionals")
        .select(`${columns}, professional_areas!inner(area_id)`)
        .in("professional_areas.area_id", placeAreaIds(place))
        .eq("category_id", categoryId)
        .eq("status", "active")
        .eq("profile_complete", true)
        .is("deleted_at", null)
        .order("rating", { ascending: false })
        .order("review_count", { ascending: false })
        .limit(24),
      supabase
        .from("professionals")
        .select(`${columns}, professional_areas(area_id)`)
        .eq("category_id", categoryId)
        .eq("status", "active")
        .eq("profile_complete", true)
        .is("deleted_at", null)
        .is("professional_areas", null) // chose no areas
        .or(regionFilter(region))
        .order("rating", { ascending: false })
        .order("review_count", { ascending: false })
        .limit(24),
    ]);
    mustRead("professionals of the place", chosen.error ?? inRegion.error);

    professionals = ([...(chosen.data ?? []), ...(inRegion.data ?? [])] as DbProfessional[])
      .sort((a, b) => b.rating - a.rating || b.review_count - a.review_count)
      .slice(0, 24);
  }

  const said = await newestWords(professionals.map((pro) => pro.id));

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

      <div className="wall">
        <div className="page page-wide stack">
          <nav aria-label="Breadcrumb" className="crumbs">
            <Link href="/services">{isEn ? "Services" : "Υπηρεσίες"}</Link>
            <span aria-hidden="true">›</span>
            <Link href={`/services?category=${categoryId}`}>{catName}</Link>
          </nav>

          <PageHead title={isEn ? `${catName} in ${areaName}` : `${catName}, ${areaName}`} picture={show3d ? cat.picture : undefined}>
            {isEn ? "Read what customers say and make the call." : "Διάβασε τι λένε οι πελάτες και πάρε τηλέφωνο."}
          </PageHead>

          {professionals.length > 0 ? (
            <div className="sheet plates">
              {professionals.map((pro) => (
                <NamePlate key={pro.id} pro={{ ...pro, distanceKm: null, openToday: false }} here={areaName} said={said.get(pro.id)} />
              ))}
            </div>
          ) : (
            <section className="sheet part">
              <h2>{isEn ? "Nobody here yet" : "Κανείς εδώ ακόμα"}</h2>
              <p style={{ margin: "0 0 1rem", fontSize: "var(--type-2)", lineHeight: 1.5, color: "var(--color-text)" }}>
                {isEn ? "Look in the areas nearby, or in all of Greece." : "Δες στις κοντινές περιοχές ή σε όλη την Ελλάδα."}
              </p>
              <Link href={`/services?category=${categoryId}`}><Button variant="primary">{isEn ? "Search everywhere" : "Ψάξε παντού"}</Button></Link>
            </section>
          )}

          {siblingAreas.length > 0 && (
            <nav aria-labelledby="near" className="sheet part">
              <h2 id="near">{isEn ? "Nearby areas" : "Κοντινές περιοχές"}</h2>
              <ul className="words">
                {siblingAreas.map((sa) => <li key={sa.id}><Link href={`/${categoryId}/${sa.id}`} className="quiet-link">{isEn ? sa.nameEn : sa.nameEl}</Link></li>)}
              </ul>
            </nav>
          )}

          {relatedCats.length > 0 && (
            <nav aria-labelledby="others" className="sheet part">
              <h2 id="others">{isEn ? `Others in ${areaName}` : `Άλλοι ειδικοί, ${areaName}`}</h2>
              <ul className="words">
                {relatedCats.map((rc) => <li key={rc.id}><Link href={`/${rc.id}/${areaId}`} className="quiet-link">{isEn && rc.nameEn ? rc.nameEn : rc.nameEl}</Link></li>)}
              </ul>
            </nav>
          )}

          <p style={{ margin: 0, paddingInline: "1.25rem" }}>
            <Link href="/professionals" className="quiet-link">{isEn ? "Is this your trade? Put your name here" : "Κάνεις αυτή τη δουλειά; Βάλε το όνομά σου εδώ"} <ArrowRight size={18} aria-hidden="true" /></Link>
          </p>
        </div>
      </div>
    </>
  );
}
