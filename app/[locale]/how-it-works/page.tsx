// =============================================================
// app/[locale]/how-it-works/page.tsx
// =============================================================
// "Πώς λειτουργεί": three steps for whoever looks for somebody, the three
// ways of booking, and the usual questions. Professionals have a page of
// their own (/professionals); here is only the way to it.
// =============================================================

import type { Metadata } from "next";
import { ArrowRight, ChevronDown } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { pageMetadata } from "@/lib/seo";
import { annualOf } from "@/lib/pricing";
import { formatter } from "@/lib/format";
import { getCategories } from "@/lib/categories-server";
import { getPlans } from "@/lib/prices-server";
import Button from "@/components/ui/Button";
import PageHead from "@/components/ui/PageHead";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "howItWorks" });
  return pageMetadata({
    locale, path: "/how-it-works",
    title: t("heroTitle1"),   // "Πώς Λειτουργεί" — layout adds "| Trustia.gr"
    description: t("metaDesc"),
  });
}

export default async function HowItWorksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, plans, categories] = await Promise.all([getTranslations("howItWorks"), getPlans(), getCategories()]);
  // Everything about bookings shows only while some trade takes them (migration 180)
  const canBook = categories.some((c) => c.booking);
  const price = formatter(locale === "en").price(Math.min(...Object.values(annualOf(plans).perMonth)));

  return (
    <div className="wall">
      <div className="page stack">
        <PageHead title={t("heroTitle1")} picture="search">{t("heroSub1")}</PageHead>

        {/* The order matters here, so the steps are a numbered list */}
        <section className="sheet part">
          <ol className="steps">
            {([1, 2, 3] as const).map((n) => (
              <li key={n}><h2>{t(`step${n}Title`)}</h2><p>{t(`step${n}Desc`)}</p></li>
            ))}
          </ol>
          <Link href="/services"><Button variant="primary" size="lg">{t("ctaBtn")}</Button></Link>
        </section>

        {canBook && <section className="sheet part">
          <h2>{t("modesTitle")}</h2>
          <dl className="answers">
            {([1, 2, 3] as const).map((n) => (
              <div key={n}><dt>{t(`mode${n}Title`)}</dt><dd>{t(`mode${n}Sees`)}</dd></div>
            ))}
          </dl>
        </section>}

        <section className="sheet part">
          <h2>{t("faqTitle")}</h2>
          {([1, 2, 3, 4, 5, 6] as const).filter((n) => canBook || n !== 4).map((n) => ( // 4: cancelling an appointment
            <details key={n} className="question">
              <summary>{t(`faq${n}Q`)}<ChevronDown size={20} aria-hidden="true" /></summary>
              <p>{t(`faq${n}A`, { price })}</p>
            </details>
          ))}
        </section>

        <p style={{ margin: 0, paddingInline: "1.25rem" }}>
          <Link href="/professionals" className="quiet-link">{t("proLink")} <ArrowRight size={18} aria-hidden="true" /></Link>
        </p>
      </div>
    </div>
  );
}
