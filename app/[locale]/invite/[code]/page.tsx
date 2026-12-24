// =============================================================
// app/[locale]/invite/[code]/page.tsx
// =============================================================
// Review invitation landing page.
//
// FLOW
//   1. Ask the database whether the code is open (open_invitation)
//   2. No answer: unknown, expired or used up
//   3. Fetch the professional's slug
//   4. Redirect to /professional/[slug]?invite=[code]
//      — the professional profile page reads ?invite= and
//        auto-opens WriteReviewModal pre-set to invitation type
//
// If the code is invalid or exhausted, show a friendly error page.
// =============================================================

import ObjectPicture from "@/components/three/ObjectPicture";
import type { Metadata }                      from "next";
import { redirect }                          from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient }                      from "@/lib/supabase/server";
import { mustRead } from "@/lib/supabase/must-read";
import { Link }                              from "@/i18n/navigation";

type PageParams = Promise<{ locale: string; code: string }>;

// Personal links have no place in search engines
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function InvitePage({ params }: { params: PageParams }) {
  const { locale, code } = await params;
  setRequestLocale(locale);

  const t        = await getTranslations({ locale, namespace: "invite" });
  const supabase = await createClient();

  // ── 1. Check the code ────────────────────────────────────────
  // No row when it is unknown, used up or expired. The table itself is
  // closed to visitors, or anyone could list all codes (migration 033).
  const { data: inv, error: invError } = await supabase
    .rpc("open_invitation", { p_code: code })
    .maybeSingle<{ id: string; professional_id: string }>();
  mustRead("invitation", invError);

  // ── 2. Not valid ─────────────────────────────────────────────
  if (!inv) {
    return (
      <div
        style={{
          minHeight:       "calc(100vh - 72px)",
          display:         "flex",
          alignItems:      "center",
          justifyContent:  "center",
          padding:         "2rem",
          backgroundColor: "var(--color-bg-light)",
        }}
      >
        <div
          style={{
            maxWidth:        "420px",
            width:           "100%",
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            padding:         "2.5rem 2rem",
            textAlign:       "center",
          }}
        >
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="mail" size={112} /></div>
          <h1
            style={{
              fontSize:     "1.25rem",
              fontWeight:   700,
              color:        "var(--color-text)",
              margin:       "0 0 0.5rem",
            }}
          >
            {t("invalidTitle")}
          </h1>
          <p
            style={{
              fontSize:  "0.9rem",
              color:     "var(--color-text-muted)",
              margin:    "0 0 1.5rem",
              lineHeight: 1.6,
            }}
          >
            {t("invalidHint")}
          </p>
          <Link
            href="/"
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              padding:         "0.625rem 1.5rem",
              backgroundColor: "var(--color-primary-fill)",
              color:           "#fff",
              borderRadius:    "10px",
              fontWeight:      700,
              fontSize:        "0.9375rem",
              textDecoration:  "none",
            }}
          >
            {t("goHome")}
          </Link>
        </div>
      </div>
    );
  }

  // ── 3. Fetch professional slug ───────────────────────────────
  const { data: pro } = await supabase
    .from("professionals")
    .select("slug, id")
    .eq("id", inv.professional_id)
    .maybeSingle();

  if (!pro) {
    // Professional deleted — treat as invalid
    redirect(`/${locale}`);
  }

  const proPath = pro.slug ?? pro.id;

  // ── 4. Redirect to professional profile with invite param ────
  redirect(`/${locale === "el" ? "" : locale + "/"}professional/${proPath}?invite=${code}`);
}
