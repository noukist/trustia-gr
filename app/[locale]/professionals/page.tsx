// =============================================================
// app/[locale]/professionals/page.tsx
// =============================================================
// Why a professional would want a page here. Public.
//
// The price cards are in components/professionals/PlanCards.tsx.
//
// SECTIONS (the look: "ONE LOOK" in app/globals.css)
//   1. What it is, and the button
//   2. Why there is no commission, and a word to whoever is just starting
//   3. Three steps
//   4. What else is in it
//   5. Prices, and the button again
// The promise "one place in five is for new members" is kept by
// lib/new-members.ts: change the number there and the text here together.
// =============================================================

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { pageMetadata } from "@/lib/seo";
import Button        from "@/components/ui/Button";
import Travels       from "@/components/ui/Travels";
import ObjectPicture from "@/components/three/ObjectPicture";
import PlanCards     from "@/components/professionals/PlanCards";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "professionals" });
  return pageMetadata({
    locale, path: "/professionals",
    title: t("metaTitle"),      // layout adds "| Trustia.gr"
    description: t("metaDesc"),
  });
}

export default async function ProfessionalsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("professionals");
  const start = <Button size="lg" href="/register/professional">{t("startBtn")}</Button>;

  return (
    <div className="wall">
      <style>{`
        .for-pros { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; padding-block: 1.5rem 3rem; }
        .for-pros .part p, .for-pros-head p, .for-pros-prices > p { margin: 0; font-size: var(--type-2); line-height: 1.55; color: var(--color-text); text-wrap: pretty; }
        .for-pros-head { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1rem; align-items: center; margin-bottom: 1rem; }
        .for-pros-head > div > p { margin: 0.875rem 0 1.25rem; max-width: 34ch; font-size: var(--type-3); line-height: 1.4; }
        .for-pros-go { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 1.25rem; }
        .for-pros .part > h2 { font-size: var(--type-4); line-height: 1.2; color: var(--color-heading); }
        .for-pros .part > p { margin-top: 0.625rem; max-width: 60ch; }
        .for-pros-list { display: grid; gap: 1.25rem; margin: 1.125rem 0 0; padding: 0; list-style: none; counter-reset: step; }
        .for-pros-list h3 { margin: 0 0 0.125rem; font-size: var(--type-3); font-weight: 800; line-height: 1.3; color: var(--color-text); }
        .for-pros .for-pros-list p { color: var(--color-text-muted); }
        ol.for-pros-list > li { position: relative; padding-left: 2.25rem; counter-increment: step; }
        ol.for-pros-list > li::before { content: counter(step); position: absolute; left: 0; top: 0; font-size: var(--type-4); font-weight: 800; line-height: 1.05; color: var(--color-primary-text); }
        .for-pros-prices { margin-top: 1.5rem; scroll-margin-top: 5rem; }
        .for-pros-prices > p { margin: 0.5rem 0 1.25rem; max-width: 60ch; }
        @media (min-width: 768px) {
          .for-pros { padding-block: 3rem 5rem; }
          .for-pros-head { margin-bottom: 2rem; }
          .for-pros-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .for-pros-two > .part + .part { border-top: 0; border-left: 1px solid var(--color-border); }
        }
        /* The object would squeeze the words: on a phone it stands small next to the title */
        @media (max-width: 767px) { .for-pros-head { align-items: start; } .for-pros-head > :first-child { display: contents; } .for-pros-head > :first-child > :not(h1) { grid-column: 1 / -1; order: 1; } .for-pros-head > div > p { margin: 0; } }
      `}</style>
      <div className="wall-in for-pros">

        {/* ── 1. What it is ── */}
        <div className="for-pros-head">
          <div>
            <h1 className="title-page">{t("pageTitle")}</h1>
            <p>{t("pageSub")}</p>
            <div className="for-pros-go">
              {start}
              <a href="#pricing" className="quiet-link">{t("seePrices")}</a>
            </div>
          </div>
          <Travels name="object-for-professionals"><div className="profile-object"><ObjectPicture name="toolbox" size={128} /></div></Travels>
        </div>

        {/* ── 2. Why, and for whom ── */}
        <div className="sheet for-pros-two">
          <section className="part">
            <h2 className="title-section">{t("fairTitle")}</h2>
            <p>{t("fairText")}</p>
          </section>
          <section className="part">
            <h2 className="title-section">{t("newTitle")}</h2>
            <p>{t("newText")}</p>
          </section>
        </div>

        {/* ── 3 and 4. How it goes, and what else there is ── */}
        <div className="sheet for-pros-two">
          <section className="part">
            <h2 className="title-section">{t("howTitle")}</h2>
            <ol className="for-pros-list">
              {([1, 2, 3] as const).map((n) => <li key={n}><h3>{t(`how${n}Title`)}</h3><p>{t(`how${n}Text`)}</p></li>)}
            </ol>
          </section>
          <section className="part">
            <h2 className="title-section">{t("moreTitle")}</h2>
            <ul className="for-pros-list">
              {([1, 2, 3, 4] as const).map((n) => <li key={n}><h3>{t(`more${n}Title`)}</h3><p>{t(`more${n}Text`)}</p></li>)}
            </ul>
          </section>
        </div>

        {/* ── 5. Prices ── one per group; 3, 6 or 12 months are on /professionals/pricing */}
        <section id="pricing" className="for-pros-prices">
          <h2 className="title-section">{t("costTitle")}</h2>
          <p>{t("pricingBanner")}</p>
          <PlanCards choose={false} />
          <p style={{ margin: "0 0 1.5rem" }}>{t("pricingFoundingNote")}</p>
          <div className="for-pros-go">
            {start}
            <span style={{ fontSize: "var(--type-1)", color: "var(--color-text-muted)" }}>{t("noCard")}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
