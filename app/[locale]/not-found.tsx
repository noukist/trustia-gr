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
    <div className="lost">
      {/* The unfinished room of the home page. Decorative: the text says it all */}
      <div className="lost-picture" aria-hidden="true" />
      <div className="lost-text">
        <p>404</p>
        <h1>{t("title")}</h1>
        <p>{t("description")}</p>
        <Link href="/">{t("backHome")}</Link>
        <Link href="/services" className="lost-second">{t("search")}</Link>
      </div>
    </div>
  );
}
