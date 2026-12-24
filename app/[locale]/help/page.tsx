// =============================================================
// app/[locale]/help/page.tsx: Βοήθεια / Help
// =============================================================
// All the help articles and the search. Open to everybody. The texts are
// in lib/help/articles.ts.
// =============================================================

import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ArticleList from "@/components/help/ArticleList";
import HelpSearch from "@/components/help/HelpSearch";
import WriteToUs from "@/components/help/WriteToUs";
import PictureGroup from "@/components/three/PictureGroup";
import { ARTICLES, inLocale, type Audience } from "@/lib/help/articles";
import { getFill } from "@/lib/help/values";
import { pageMetadata } from "@/lib/seo";

type PageParams = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  return locale === "en"
    ? pageMetadata({ locale, path: "/help", title: "Help", description: "Answers about appointments, reviews, accounts and subscriptions on Trustia." })
    : pageMetadata({ locale, path: "/help", title: "Βοήθεια", description: "Απαντήσεις για ραντεβού, κριτικές, λογαριασμούς και συνδρομές στο Trustia." });
}

export default async function HelpPage({ params }: { params: PageParams }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const fill = await getFill();

  const articles = ARTICLES.map((a) => ({ slug: a.slug, for: a.for, title: inLocale(a.title, locale), short: fill(inLocale(a.short, locale)) }));
  const groups: { id: Audience; title: string }[] = [
    { id: "customer", title: say("Ψάχνω επαγγελματία", "I am looking for a professional") },
    { id: "all",      title: say("Για όλους", "For everybody") },
    { id: "pro",      title: say("Είμαι επαγγελματίας", "I am a professional") },
  ];

  return (
    <div style={{ maxWidth: "760px", margin: "0 auto", padding: "2.5rem 1.25rem 4rem", color: "var(--color-text)" }}>
      <div className="page-top">
        <div>
          <h1 style={{ fontSize: "clamp(1.75rem, 5vw, 2.5rem)", fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15, margin: "0 0 0.625rem" }}>{say("Βοήθεια", "Help")}</h1>
          <p style={{ margin: 0, lineHeight: 1.6, color: "var(--color-text-muted)" }}>
            {say("Γράψε με δικά σου λόγια τι ψάχνεις.", "Write what you are looking for in your own words.")}
          </p>
        </div>
        <PictureGroup main="mail" left="phone" right="clock" size={210} />
      </div>
      <HelpSearch articles={articles.map(({ slug, title, short }) => ({ slug, title, short }))}>
        {groups.map((group) => (
          <section key={group.id} style={{ marginTop: "2rem" }}>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, margin: "0 0 0.75rem" }}>{group.title}</h2>
            <ArticleList articles={articles.filter((a) => a.for === group.id)} />
          </section>
        ))}
      </HelpSearch>
      <WriteToUs />
    </div>
  );
}
