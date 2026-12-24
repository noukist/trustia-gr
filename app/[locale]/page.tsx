// =============================================================
// app/[locale]/page.tsx — Trustia.gr Homepage
// =============================================================
// Server Component. Composes the homepage sections.
// Locale is propagated to child components via NextIntlClientProvider
// (set up in app/[locale]/layout.tsx).
// =============================================================

import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { jsonLdText } from "@/lib/json-ld";
import { pageMetadata, pageUrl, SITE_URL } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";
import { activeSeason, isSeason } from "@/lib/graphics";
import { getGraphics } from "@/lib/graphics-server";
import { isTriageShown } from "@/lib/ai/settings";
import { SITE_IS_DEMO } from "@/lib/demo";
import EntryDoor       from "@/components/home/EntryDoor";
import HeroSection     from "@/components/home/HeroSection";
import BrandStatement  from "@/components/home/BrandStatement";
import CategoryGrid    from "@/components/home/CategoryGrid";
import OpeningHouse    from "@/components/home/OpeningHouse";
import HowItWorks      from "@/components/home/HowItWorks";
import CityMap         from "@/components/home/CityMap";
import BeforeAfter     from "@/components/home/BeforeAfter";
import ProCTA          from "@/components/home/ProCTA";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  // No title: the home page keeps the full one of the layout
  return pageMetadata({ locale, path: "/", description: t("metaDesc") });
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // /?season=easter shows a season before its time: used by the preview in the admin panel
  const asked  = (await searchParams).season;
  const season = activeSeason({ ...(await getGraphics()), ...(isSeason(asked) && { season: asked }) });

  // Tells search engines the name and the logo of the site
  const siteJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${SITE_URL}/#site`, "name": "Trustia", "alternateName": "Trustia.gr", "url": pageUrl("el", "/"), "inLanguage": ["el", "en"], "publisher": { "@id": `${SITE_URL}/#org` } },
      { "@type": "Organization", "@id": `${SITE_URL}/#org`, "name": "Trustia", "url": pageUrl("el", "/"), "logo": `${SITE_URL}/brand/apple-icon.png` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(siteJsonLd) }} />
      <EntryDoor />
      <HeroSection ownWords={await isTriageShown()} />
      <BrandStatement />
      <CategoryGrid />
      <OpeningHouse season={season} />
      <HowItWorks />
      <Suspense fallback={null}>
        {/* It lists people by name, and many are made up: search engines may not quote them */}
        <div data-nosnippet={SITE_IS_DEMO || undefined}><CityMap locale={locale} /></div>
      </Suspense>
      <BeforeAfter />
      <ProCTA />
    </>
  );
}
