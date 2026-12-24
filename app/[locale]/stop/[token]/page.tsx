// =============================================================
// app/[locale]/stop/[token]/page.tsx
// =============================================================
// The link at the end of a "notify me" email (migration 071), for
// people without an account. Opening the page changes nothing: mail
// programs open links by themselves to check them. Only the button stops.
// The page never says whether the token exists, or whose it is.
// =============================================================

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import StopAlerts from "@/components/services/StopAlerts";

type PageParams = Promise<{ locale: string; token: string }>;

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "stopAlerts" });
  // The address is a key: not for search engines, and not for the next site
  return { title: t("title"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function StopPage({ params }: { params: PageParams }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return (
    <main style={{ minHeight: "calc(100vh - 72px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", backgroundColor: "var(--color-bg-light)" }}>
      <StopAlerts token={token} />
    </main>
  );
}
