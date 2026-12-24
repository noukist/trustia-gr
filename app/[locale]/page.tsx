// =============================================================
// app/[locale]/page.tsx — Trustia.gr Homepage
// =============================================================
// Server Component. Composes the homepage sections.
// Locale is propagated to child components via NextIntlClientProvider
// (set up in app/[locale]/layout.tsx).
// =============================================================

import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { activeSeason, isSeason } from "@/lib/graphics";
import { getGraphics } from "@/lib/graphics-server";
import { isTriageShown } from "@/lib/ai/settings";
import EntryDoor       from "@/components/home/EntryDoor";
import HeroSection     from "@/components/home/HeroSection";
import BrandStatement  from "@/components/home/BrandStatement";
import CategoryGrid    from "@/components/home/CategoryGrid";
import OpeningHouse    from "@/components/home/OpeningHouse";
import HowItWorks      from "@/components/home/HowItWorks";
import CityMap         from "@/components/home/CityMap";
import BeforeAfter     from "@/components/home/BeforeAfter";
import ProCTA          from "@/components/home/ProCTA";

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

  return (
    <>
      <EntryDoor />
      <HeroSection ownWords={await isTriageShown()} />
      <BrandStatement />
      <CategoryGrid />
      <OpeningHouse season={season} />
      <HowItWorks />
      <Suspense fallback={null}>
        <CityMap locale={locale} />
      </Suspense>
      <BeforeAfter />
      <ProCTA />
    </>
  );
}
