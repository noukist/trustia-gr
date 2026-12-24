// =============================================================
// lib/seo.ts
// =============================================================
// The address of the site and what search engines are told about a
// page: its one true address and its other language.
//
// trustia.gr WITHOUT www only forwards to www.trustia.gr. A canonical
// address, a sitemap line or structured data must name the address that
// answers, otherwise Google gets "the real page is there" and, there,
// "no, it is here". Take it from SITE_URL, never type it.
// =============================================================

import type { Metadata } from "next";

export const SITE_URL = "https://www.trustia.gr";

/**
 * Full address of a page. `path` is the Greek one ("/services", "/" for home);
 * English pages live under /en.
 */
export function pageUrl(locale: string, path: string): string {
  const clean = path === "/" ? "" : path;
  if (locale === "en") return `${SITE_URL}/en${clean}`;
  return `${SITE_URL}${clean || "/"}`;
}

/** The same page in both languages; Greek for everybody else */
export function pageLanguages(path: string): Record<string, string> {
  return { "el": pageUrl("el", path), "en": pageUrl("en", path), "x-default": pageUrl("el", path) };
}

/**
 * Title, description, address and sharing card of one public page.
 * A page that sets `openGraph` by itself loses the picture and the site
 * name of the layout (Next.js replaces the whole object), so use this.
 */
export function pageMetadata({ locale, path, title, description, index = true, follow = true, greekOnly = false, ogType = "website" }: {
  locale:       string;
  path:         string;
  /** Without "| Trustia.gr": the layout adds it. Leave out for the title of the home page */
  title?:       string;
  description?: string;
  /** false keeps the page out of search engines; visitors still open it */
  index?:       boolean;
  /** false also tells them not to follow its links */
  follow?:      boolean;
  /** The text exists only in Greek: /en shows the same page, so Google gets only the Greek address */
  greekOnly?:   boolean;
  ogType?:      "website" | "profile";
}): Metadata {
  const image = `/api/og?locale=${locale}`;
  return {
    ...(title && { title }),
    ...(description && { description }),
    alternates: greekOnly
      ? { canonical: pageUrl("el", path) }
      : { canonical: pageUrl(locale, path), languages: pageLanguages(path) },
    openGraph: {
      ...(title && { title }),
      ...(description && { description }),
      url:      pageUrl(locale, path),
      siteName: "Trustia.gr",
      locale:   locale === "en" ? "en_US" : "el_GR",
      type:     ogType,
      images:   [{ url: image, width: 1200, height: 630, alt: "Trustia.gr" }],
    },
    ...(!index && { robots: { index: false, follow } }),
  };
}
