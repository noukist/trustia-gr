// =============================================================
// app/[locale]/layout.tsx
// =============================================================
// Locale-aware layout for all page routes.
//
// This wraps every page with:
//   1. NextIntlClientProvider — makes translations available to
//      all client components (Navbar, forms, etc.) via useTranslations()
//   2. Navbar + Footer — shared site shell
//   3. setRequestLocale() — enables static rendering for next-intl
//
// The root app/layout.tsx handles <html>/<body> and the font.
// This layout handles everything locale-specific.
// =============================================================

import React               from "react";
import { notFound }        from "next/navigation";
import type { Metadata }   from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale }     from "next-intl/server";
import { routing }         from "@/i18n/routing";
import CategoriesProvider  from "@/components/CategoriesProvider";
import { getCategories }   from "@/lib/categories-server";
import PlansProvider       from "@/components/PlansProvider";
import { getPlans }        from "@/lib/prices-server";
import Navbar              from "@/components/layout/Navbar";
import Footer              from "@/components/layout/Footer";
import FooterByPage        from "@/components/layout/FooterByPage";
import AnnouncementBar     from "@/components/layout/AnnouncementBar";
import { SITE_URL }        from "@/lib/seo";
import PushKeeper          from "@/components/push/PushKeeper";

// ── Metadata (locale-aware) ───────────────────────────────────
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isEl = locale !== "en";
  return {
    title: {
      default: isEl
        ? "Trustia.gr — Βρες τον σωστό ειδικό. Κρίνε τον εσύ."
        : "Trustia.gr — Find the right expert. You be the judge.",
      template: "%s | Trustia.gr",
    },
    description: isEl
      ? "Βρες επαγγελματίες για κάθε ανάγκη, διάβασε κριτικές και κάλεσε απευθείας. Υδραυλικός, ηλεκτρολόγος, καθαρισμός, ανακαίνιση και πολλά ακόμα."
      : "Find professionals for every need in Greece, read reviews and call them directly. Plumbers, electricians, cleaning, renovation and more.",
    metadataBase: new URL(SITE_URL),
    // The house mark in the palette's colours; favicon.ico is the fallback for old browsers
    icons: {
      icon:  [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/api/icon", type: "image/svg+xml", sizes: "any" }],
      apple: "/brand/apple-icon.png",
    },
    appleWebApp: { title: "Trustia" }, // the name under the icon on an iPhone
    openGraph: {
      siteName: "Trustia.gr",
      locale:   isEl ? "el_GR" : "en_US",
      type:     "website",
      images: [
        {
          url:    `/api/og?locale=${locale}`,
          width:  1200,
          height: 630,
          alt:    isEl
            ? "Trustia.gr — Βρες τον σωστό ειδικό. Κρίνε τον εσύ."
            : "Trustia.gr — Find the right expert. You be the judge.",
        },
      ],
    },
    twitter: {
      card:   "summary_large_image",
      images: [`/api/og?locale=${locale}`],
    },
  };
}

// ── Static params — pre-render both locales at build time ─────
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Groups of messages/*.json that no "use client" component of a public page reads */
const SERVER_ONLY_TEXTS = new Set(["dashboard", "howItWorks", "admin", "legal", "business", "invite", "contact", "notFound", "myBookings"]);

// ── Layout ───────────────────────────────────────────────────
type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  // Return 404 for any unknown locale segment (e.g. /fr/...)
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Enable static rendering for this locale
  setRequestLocale(locale);

  // Load the translation messages for this locale
  // Only what runs in the browser needs them there. These texts are used by
  // the server alone, except "dashboard": its page sends its own set.
  const messages = Object.fromEntries(Object.entries(await getMessages()).filter(([name]) => !SERVER_ONLY_TEXTS.has(name)));

  return (
    // NextIntlClientProvider makes messages available to all
    // client components nested under this layout (e.g. Navbar, forms).
    <NextIntlClientProvider locale={locale} messages={messages}>
      <CategoriesProvider categories={await getCategories()}>
        {/* First stop of the Tab key: past the menu, straight to the page */}
        <a href="#content" className="skip-link">{locale === "en" ? "Skip to content" : "Μετάβαση στο περιεχόμενο"}</a>
        <PlansProvider plans={await getPlans()}>
          <AnnouncementBar locale={locale} />
          <Navbar />
          <PushKeeper />
          <main id="content" tabIndex={-1} style={{ outline: "none", minHeight: "calc(100vh - 64px)" }}>{children}</main>
          {/* One line under working pages (sign-in, registration, dashboard, admin), the full footer elsewhere */}
          <FooterByPage full={<Footer />} />
          {/* No pop-up about news and offers: the question is a box at sign-up
              and a switch in the profile (components/profile/EmailSettings.tsx).
              Somebody who never answered gets no such emails. */}
        </PlansProvider>
      </CategoriesProvider>
    </NextIntlClientProvider>
  );
}