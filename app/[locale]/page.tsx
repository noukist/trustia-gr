// =============================================================
// app/[locale]/page.tsx — Trustia.gr Homepage
// =============================================================
// Server Component. Composes the homepage sections.
// Locale is propagated to child components via NextIntlClientProvider
// (set up in app/[locale]/layout.tsx).
// =============================================================

import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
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
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <>
      <EntryDoor />
      <HeroSection />
      <BrandStatement />
      <CategoryGrid />
      <OpeningHouse />
      <HowItWorks />
      <Suspense fallback={null}>
        <CityMap locale={locale} />
      </Suspense>
      <BeforeAfter />
      <ProCTA />
    </>
  );
}
