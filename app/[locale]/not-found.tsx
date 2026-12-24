// =============================================================
// app/[locale]/not-found.tsx
// =============================================================
// Locale-aware 404 page.
//
// Shown when:
//   - notFound() is called from a page/layout
//   - No matching route exists inside [locale]/
//
// Uses next-intl's getLocale() to read the active locale from
// the request context set by the middleware, then renders a
// branded 404 screen with a link back to the home page.
// =============================================================

import Button from "@/components/ui/Button";
import PageHead from "@/components/ui/PageHead";
import type { Metadata }        from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Link }                  from "@/i18n/navigation";

export const metadata: Metadata = {
  // Title is set dynamically below but this satisfies static export requirements.
  // next-intl will not call generateMetadata for not-found pages — the static
  // export is used as a fallback.
  title: "404",
};

export default async function NotFound() {
  const locale = await getLocale();
  const t      = await getTranslations({ locale, namespace: "notFound" });

  return (
    <div className="wall" style={{ minHeight: "calc(100vh - 72px)" }}>
      <div className="page">
        <PageHead title={t("title")} picture="search">{t("description")}</PageHead>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem 1.25rem" }}>
          <Link href="/services"><Button variant="primary" size="lg">{t("search")}</Button></Link>
          <Link href="/" className="quiet-link">{t("backHome")}</Link>
        </div>
      </div>
    </div>
  );
}
