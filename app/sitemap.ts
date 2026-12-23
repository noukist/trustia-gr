// =============================================================
// app/sitemap.ts
// =============================================================
// Dynamic sitemap for trustia.gr.
//
// STATIC ENTRIES
//   All public pages for both locales (el = no prefix, en = /en/).
//   Locale prefix strategy: "as-needed" — Greek has no prefix.
//
// DYNAMIC ENTRIES
//   All published professional profile pages fetched from Supabase.
//   Both locale variants are included (/professional/slug and
//   /en/professional/slug share the same content but serve locale).
//
// NOTE: This runs at request time (not statically exported) because
//   professional profiles are added/updated frequently.
// =============================================================

import type { MetadataRoute } from "next";
import { createClient }       from "@/lib/supabase/server";
import { fetchAll }           from "@/lib/supabase/fetch-all";
import { CITY_PLACES, isListed, servesAreaPage } from "@/lib/areaPages";
import { getCategories } from "@/lib/categories-server";
import { NOT_DEMO_FILTER }    from "@/lib/demo";
import { ARTICLES }           from "@/lib/help/articles";

const BASE = "https://trustia.gr";

// ── Static pages ──────────────────────────────────────────────
// Paths that don't have locale prefix for Greek (defaultLocale).
// English always gets /en prefix.
const STATIC_PATHS = [
  { path: "/",                       priority: 1.0, changeFrequency: "weekly"  as const },
  { path: "/services",               priority: 0.9, changeFrequency: "daily"   as const },
  { path: "/how-it-works",           priority: 0.7, changeFrequency: "monthly" as const },
  { path: "/register",               priority: 0.6, changeFrequency: "monthly" as const },
  { path: "/register/professional",  priority: 0.7, changeFrequency: "monthly" as const },
  { path: "/professionals",          priority: 0.8, changeFrequency: "monthly" as const },
  { path: "/professionals/pricing",  priority: 0.7, changeFrequency: "monthly" as const },
  { path: "/contact",                priority: 0.5, changeFrequency: "monthly" as const },
  { path: "/help",                   priority: 0.5, changeFrequency: "monthly" as const },
  ...ARTICLES.map((a) => ({ path: `/help/${a.slug}`, priority: 0.4, changeFrequency: "monthly" as const })),
  { path: "/reviews-policy",         priority: 0.4, changeFrequency: "yearly"  as const },
  { path: "/terms",                  priority: 0.2, changeFrequency: "yearly"  as const },
  { path: "/privacy",                priority: 0.2, changeFrequency: "yearly"  as const },
  { path: "/cookies",                priority: 0.2, changeFrequency: "yearly"  as const },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ── Static entries (both locales) ─────────────────────────
  const staticEntries: MetadataRoute.Sitemap = STATIC_PATHS.flatMap(({ path, priority, changeFrequency }) => [
    // Greek (no prefix)
    {
      url:             `${BASE}${path}`,
      lastModified:    new Date(),
      changeFrequency,
      priority,
    },
    // English (/en prefix)
    {
      url:             `${BASE}/en${path}`,
      lastModified:    new Date(),
      changeFrequency,
      priority: Math.max(priority - 0.1, 0.1),   // slightly lower than Greek
    },
  ]);

  // ── Dynamic professional profile pages ─────────────────────
  let proEntries: MetadataRoute.Sitemap = [];
  // Real professionals only; the city pages below are counted from them
  let pros: { slug: string | null; updated_at: string | null; category_id: string; city: string | null; profile_complete: boolean; professional_areas: { area_id: string }[] }[] = [];
  try {
    const supabase = await createClient();
    const { data: professionals } = await fetchAll((from, to) => supabase
      .from("professionals")
      .select("slug, updated_at, category_id, city, profile_complete, professional_areas(area_id)")
      .eq("status", "active")
      .is("deleted_at", null)
      .or(NOT_DEMO_FILTER)
      .order("id")
      .range(from, to));

    pros = professionals ?? [];
    proEntries = pros.flatMap((pro) => {
      if (!pro.slug) return [];
      const lastMod = pro.updated_at ? new Date(pro.updated_at) : new Date();
      return [
        // Greek
        {
          url:             `${BASE}/professional/${pro.slug}`,
          lastModified:    lastMod,
          changeFrequency: "weekly" as const,
          priority:        0.7,
        },
        // English
        {
          url:             `${BASE}/en/professional/${pro.slug}`,
          lastModified:    lastMod,
          changeFrequency: "weekly" as const,
          priority:        0.6,
        },
      ];
    });
  } catch {
    // Supabase unavailable at build time — return static entries only
  }

  const categories = await getCategories();

  // ── Category service pages ────────────────────────────────
  // /services?category=X are key landing pages for SEO — one per category.
  // Query-param URLs are valid in sitemaps (RFC 7230).
  const categoryEntries: MetadataRoute.Sitemap = categories.flatMap((cat) => [
    {
      url:             `${BASE}/services?category=${encodeURIComponent(cat.id)}`,
      lastModified:    new Date(),
      changeFrequency: "weekly" as const,
      priority:        0.8,
    },
    {
      url:             `${BASE}/en/services?category=${encodeURIComponent(cat.id)}`,
      lastModified:    new Date(),
      changeFrequency: "weekly" as const,
      priority:        0.7,
    },
  ]);

  // ── City pages (/plumber/kavala) ──────────────────────────
  // Only those with enough real professionals: see lib/areaPages.ts.
  const cityEntries: MetadataRoute.Sitemap = categories.flatMap((cat) =>
    CITY_PLACES
      .filter((place) => isListed(place, pros.filter((p) =>
        p.category_id === cat.id && p.profile_complete
        && servesAreaPage({ city: p.city, areas: p.professional_areas.map((a) => a.area_id) }, place)).length))
      .flatMap((place) => [
        { url: `${BASE}/${cat.id}/${place.id}`,    lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.85 },
        { url: `${BASE}/en/${cat.id}/${place.id}`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.75 },
      ]));

  return [...staticEntries, ...categoryEntries, ...cityEntries, ...proEntries];
}
