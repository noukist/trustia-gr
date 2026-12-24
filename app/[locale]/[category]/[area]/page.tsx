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
import { cache } from "react";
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
import { profileHref } from "@/lib/trades";
import AlsoDoes from "@/components/ui/AlsoDoes";
import { getCategories } from "@/lib/categories-server";
import { CITY_PLACES, findPlace, isListed, nearbyPlaces, servesAreaPage, type AreaPro } from "@/lib/areaPages";
import { fetchAll }                     from "@/lib/supabase/fetch-all";
import Button                           from "@/components/ui/Button";
import { isDemoProfessional, NOT_DEMO_FILTER } from "@/lib/demo";
import { getGraphics }                  from "@/lib/graphics-server";
import { formatter } from "@/lib/format";
import Rating from "@/components/ui/Rating";
import { isOnVacation } from "@/lib/open-today";
import { newMemberEvery, withNewMembers } from "@/lib/new-members";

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
  lat:             number | null;
  lng:             number | null;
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

/** The real professionals of a category: they decide whether a page is listed (lib/areaPages.ts) */
const realPros = cache(async (categoryId: string): Promise<AreaPro[]> => {
  const supabase = await createClient();
  const { data, error } = await fetchAll((from, to) => supabase
    .from("professionals")
    .select("id, city, lat, lng, professional_areas(area_id)")
    .contains("category_ids", [categoryId])
    .eq("status", "active")
    .eq("profile_complete", true)
    .is("deleted_at", null)
    .or(NOT_DEMO_FILTER)
    .order("id")
    .range(from, to));
  // Without an answer the page would tell Google not to list it
  mustRead("real professionals of the category", error);
  return data.map(({ professional_areas, ...pro }) => ({ ...pro, areas: professional_areas.map((a) => a.area_id as string) }));
});

// ── Metadata ───────────────────────────────────────────────────
export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale, category: categoryId, area: areaId } = await params;

  const cat    = findCategory(await getCategories(), categoryId);
  const place  = findPlace(areaId);
  if (!cat || !place) return {};

  const catName  = locale === "en" && cat.nameEn ? cat.nameEn : cat.nameEl;
  const areaName = locale === "en" ? place.nameEn : place.nameEl;
  const listed   = isListed(place, await realPros(categoryId));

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
  const fullPlace   = place.kind === "city" ? areaName : `${areaName}, ${regionName}`;

  // ── DB: fetch professionals for this category + region ──────
  const supabase = await createClient();

  // Whoever chose this area (or any area of this side or city) in the dashboard, and those based
  // near it who chose no areas (lib/areas.ts). When there are none the page says so,
  // instead of listing people from the other end of the country.
  const columns = "id, slug, first_name, last_name, avatar_url, category_id, category_ids, city, lat, lng, rating, review_count, list_score, created_at, price_text, booking_mode, booking_enabled, vacation_start, vacation_end";
  const { data: everyone, error } = await fetchAll((from, to) => supabase
    .from("professionals")
    .select(`${columns}, professional_areas(area_id)`)
    .contains("category_ids", [categoryId])
    .eq("status", "active")
    .eq("profile_complete", true)
    .is("deleted_at", null)
    .order("list_score", { ascending: false })
    .order("review_count", { ascending: false })
    .order("id")
    .range(from, to));
  mustRead("professionals of the category", error);

  const servesHere = (everyone as unknown as (DbProfessional & { professional_areas: { area_id: string }[] })[])
    .filter((p) => servesAreaPage({ ...p, areas: p.professional_areas.map((a) => a.area_id) }, place));

  // As in the search: not those on vacation, nor those whose subscription has ended
  const { data: ended, error: endedError } = await supabase.rpc("expired_professional_ids", undefined, { get: true });
  mustRead("expired professionals", endedError);
  const gone = new Set((ended ?? []) as string[]);
  // Our own order, with a place for new members (lib/new-members.ts)
  const professionals: DbProfessional[] = withNewMembers(
    servesHere.filter((p) => !gone.has(p.id) && !isOnVacation(p)), await newMemberEvery(),
  ).slice(0, SHOWN);

  const said = await newestWords(professionals.map((pro) => pro.id));

  // ── Sibling areas (for "Other areas" section) ─────────────
  const siblingAreas = nearbyPlaces(place).slice(0, 14);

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
                <NamePlate key={pro.id} pro={{ ...pro, distanceKm: null, openToday: false }} foundAs={categoryId} place={place.kind === "area" ? place.id : null} here={areaName} said={said.get(pro.id)} />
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
