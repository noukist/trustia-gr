/**
 * i18n/routing.ts
 *
 * Single source of truth for locale routing configuration.
 *
 * Strategy: "as-needed" prefix
 *   - Greek (default) keeps existing URLs:   /services, /login, /dashboard
 *   - English gets a prefix:                 /en/services, /en/login, /en/dashboard
 *
 * This preserves any existing Google-indexed Greek URLs while adding
 * clean English equivalents for SEO targeting English-speaking expats.
 */

import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["el", "en"],
  defaultLocale: "el",

  // Greek stays prefix-free; English gets /en/...
  localePrefix: "as-needed",

  // Greek for everybody, whatever the browser speaks (the owner, 24 December 2026).
  // English is for whoever presses it: the button writes LANGUAGE_COOKIE and
  // proxy.ts reads it. next-intl must neither guess nor write a cookie of its own.
  localeDetection: false,
  localeCookie:    false,
});

/** The language the person pressed. Not NEXT_LOCALE: that one was often written without anybody choosing */
export const LANGUAGE_COOKIE = "trustia_lang";

export type Locale = (typeof routing.locales)[number];
