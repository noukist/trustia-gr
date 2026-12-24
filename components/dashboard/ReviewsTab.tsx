// =============================================================
// components/dashboard/ReviewsTab.tsx
// =============================================================
// Server Component — shows a professional's received reviews.
//
// DATA
//   Fetches from reviews table filtered by professional_id.
//   RLS: reviews_read_active policy allows SELECT where
//   deleted_at IS NULL AND status = 'active'.
//
// LAYOUT
//   - Summary card: weighted avg rating + count by type
//   - Review cards: stars, text, type badge, date
//   - Sorted: newest first
//
// REVIEW TYPES (from PRD Section 37)
//   verified   (weight 2.0) — from a completed booking — green badge
//   invitation (weight 1.0) — via the professional's invite link — amber badge
//   user       (weight 0.5) — standard anonymous — grey badge
// =============================================================

import ReportButton from "@/components/professional/ReportButton";
import { reviewKind, type ReviewKind } from "@/lib/review-kinds";
import ReviewFacts from "@/components/reviews/ReviewFacts";
import type { ReviewFacts as Facts } from "@/lib/review-facts";
import ObjectPicture from "@/components/three/ObjectPicture";
import { createClient }              from "@/lib/supabase/server";
import { getLocale, getTranslations } from "next-intl/server";
import InviteLinksManager             from "@/components/dashboard/InviteLinksManager";
import FirstReviews                    from "@/components/dashboard/FirstReviews";
import ReviewReply                    from "@/components/dashboard/ReviewReply";

// ── DB row type ───────────────────────────────────────────────

interface DbReview {
  id:         string;
  rating:     number;
  text:       string | null;
  type:       ReviewKind;
  /** This professional said that the job never happened (migration 131) */
  professional_disagrees: boolean;
  weight:     number;
  created_at: string;
  /** The professional's public answer */
  review_replies: { text: string } | null;
}

// ── Type color map (labels come from i18n) ────────────────────

const REVIEW_TYPE_STYLE: Record<
  string,
  { icon: string; bg: string; color: string }
> = {
  verified:   { icon: "✓", bg: "var(--color-success-bg)", color: "var(--color-success-text)" },
  invitation: { icon: "↗", bg: "var(--color-warning-bg)", color: "var(--color-warning-text)" },
  user:       { icon: "★", bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)" },
};

// ── Star renderer ─────────────────────────────────────────────

function Stars({
  rating,
  size = "1rem",
  ariaLabel,
}: {
  rating:    number;
  size?:     string;
  ariaLabel: string;
}) {
  const full  = Math.min(5, Math.max(0, Math.round(rating)));
  const empty = 5 - full;
  return (
    <span
      style={{
        color:         "var(--color-accent-text)",
        fontSize:       size,
        letterSpacing:  "-1px",
        lineHeight:     1,
      }}
      aria-label={ariaLabel}
    >
      {"★".repeat(full)}{"☆".repeat(empty)}
    </span>
  );
}

// ── Component ─────────────────────────────────────────────────

export default async function ReviewsTab({ professionalId }: { professionalId: string }) {
  const locale   = await getLocale();
  const t        = await getTranslations({ locale, namespace: "dashboard.reviews" });
  const supabase = await createClient();

  // Date locale for Intl.DateTimeFormat
  const dateLocale = locale === "el" ? "el-GR" : "en-GB";

  const userId = (await supabase.auth.getUser()).data.user?.id ?? null; // reports carry the name of who wrote them

  // The totals of the one-tap questions, as on the public profile
  const { data: facts } = await supabase
    .from("review_facts").select("*").eq("professional_id", professionalId).maybeSingle<Facts>();

  const { data, error } = await supabase
    .from("reviews")
    .select("id, rating, text, type, weight, created_at, professional_disagrees, review_replies(text)")
    .eq("professional_id", professionalId)
    .is("deleted_at", null)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("[ReviewsTab] fetch error:", error.message);
  }

  const rows = (data ?? []) as unknown as DbReview[];

  // ── Empty state ───────────────────────────────────────────

  if (rows.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {/* Invite links manager always visible so pros can generate links
            even before they have any reviews */}
        <FirstReviews professionalId={professionalId} />
        <InviteLinksManager professionalId={professionalId} />

        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            padding:         "1.5rem",
          }}
        >
          <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="star" size={104} /></div>
            <h2
              style={{
                fontSize:     "1.125rem",
                fontWeight:   700,
                color:        "var(--color-text)",
                marginBottom: "0.5rem",
              }}
            >
              {t("empty")}
            </h2>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
              {t("emptyHint")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Summary stats ─────────────────────────────────────────

  // Weighted average: Σ(rating × weight) / Σ(weight)
  // Counted by the database, which also knows when the first reviews stop counting (migration 140)
  const { data: standing } = await supabase.from("professionals").select("rating").eq("id", professionalId).maybeSingle<{ rating: number | null }>();
  const weightedAvg    = Number(standing?.rating ?? 0);

  // Simple average for display
  const simpleAvg      = rows.reduce((s, r) => s + r.rating, 0) / rows.length;

  const countVerified   = rows.filter((r) => r.type === "verified").length;
  const countInvitation = rows.filter((r) => r.type === "invitation").length;
  const countFirst      = rows.filter((r) => r.type === "founding").length;
  const countUser       = rows.filter((r) => r.type === "user" || r.type === "phone").length;

  // ── Render ────────────────────────────────────────────────

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

      <FirstReviews professionalId={professionalId} />

      {/* ── Invite links manager ── */}
      <InviteLinksManager professionalId={professionalId} />

      {/* ── Summary card ── */}
      <div
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          border:          "1.5px solid var(--color-border)",
          borderRadius:    "14px",
          padding:         "1.25rem 1.5rem",
          display:         "flex",
          flexWrap:        "wrap",
          alignItems:      "center",
          gap:             "2rem",
        }}
      >
        {/* Overall rating */}
        <div style={{ textAlign: "center" }}>
          <p
            style={{
              fontSize:   "2.75rem",
              fontWeight: 800,
              color:      "var(--color-text)",
              margin:     "0 0 0.125rem",
              lineHeight: 1,
            }}
          >
            {simpleAvg.toFixed(1)}
          </p>
          <Stars
            rating={Math.round(simpleAvg)}
            size="1.1rem"
            ariaLabel={t("starsAriaLabel", { rating: simpleAvg.toFixed(1) })}
          />
          <p
            style={{
              fontSize: "0.775rem",
              color:    "var(--color-text-muted)",
              margin:   "0.375rem 0 0",
            }}
          >
            {t("count", { count: rows.length })}
          </p>
        </div>

        {/* Breakdown by type */}
        <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
          {countVerified > 0 && (
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-success-text)", margin: "0 0 0.2rem", lineHeight: 1 }}>
                {countVerified}
              </p>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
                {t("countVerifiedLabel")}
              </p>
            </div>
          )}
          {countInvitation > 0 && (
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-warning-text)", margin: "0 0 0.2rem", lineHeight: 1 }}>
                {countInvitation}
              </p>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
                {t("countInvitationLabel")}
              </p>
            </div>
          )}
          {countFirst > 0 && (
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-warning-text)", margin: "0 0 0.2rem", lineHeight: 1 }}>
                {countFirst}
              </p>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
                {locale === "en" ? "Earlier customers" : "Παλιοί πελάτες"}
              </p>
            </div>
          )}
          {countUser > 0 && (
            <div style={{ textAlign: "center" }}>
              <p style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-neutral-text)", margin: "0 0 0.2rem", lineHeight: 1 }}>
                {countUser}
              </p>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
                {t("countUserLabel")}
              </p>
            </div>
          )}
        </div>

        {/* Weighted score note (trust-based scoring) */}
        {rows.length > 1 && (
          <div
            style={{
              marginLeft:      "auto",
              textAlign:       "right",
              fontSize:        "0.775rem",
              color:           "var(--color-text-muted)",
              lineHeight:      1.5,
            }}
          >
            <p style={{ margin: "0 0 0.125rem", fontWeight: 700, color: "var(--color-text)" }}>
              {t("weightedScore")}
            </p>
            <p style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--color-primary-text)" }}>
              {weightedAvg.toFixed(1)}
            </p>
          </div>
        )}
      </div>

      <ReviewFacts facts={facts} say={(greek, english) => (locale === "en" ? english : greek)} />

      {/* ── Review cards ── */}
      {rows.map((review) => {
        const typeStyle = REVIEW_TYPE_STYLE[review.professional_disagrees ? "user" : review.type] ?? REVIEW_TYPE_STYLE.user;
        // Translated label for the type badge
        const typeLabel =
          review.professional_disagrees ? (locale === "en" ? "From a booking. You say there was no job." : "Από κράτηση. Λες ότι δεν έγινε δουλειά.") :
          review.type === "verified"   ? t("typeVerified")   :
          review.type === "invitation" ? t("typeInvitation") :
          reviewKind(review.type, (el, en) => (locale === "en" ? en : el))?.badge ??
          t("typeUser");

        return (
          <div
            key={review.id}
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px solid var(--color-border)",
              borderRadius:    "14px",
              padding:         "1.25rem",
              display:         "flex",
              flexDirection:   "column",
              gap:             "0.75rem",
            }}
          >
            {/* Stars + meta row */}
            <div
              style={{
                display:        "flex",
                justifyContent: "space-between",
                alignItems:     "center",
                flexWrap:       "wrap",
                gap:            "0.5rem",
              }}
            >
              <Stars
                rating={review.rating}
                ariaLabel={t("starsAriaLabel", { rating: review.rating })}
              />

              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                {/* Type badge */}
                <span
                  style={{
                    display:         "inline-flex",
                    alignItems:      "center",
                    gap:             "0.25rem",
                    fontSize:        "0.75rem",
                    fontWeight:      700,
                    color:           typeStyle.color,
                    backgroundColor: typeStyle.bg,
                    padding:         "0.2rem 0.625rem",
                    borderRadius:    "99px",
                    whiteSpace:      "nowrap",
                  }}
                >
                  {typeStyle.icon} {typeLabel}
                </span>

                {/* Date */}
                <span style={{ fontSize: "0.775rem", color: "var(--color-text-muted)" }}>
                  {new Date(review.created_at).toLocaleDateString(dateLocale, { timeZone: "Europe/Athens" })}
                </span>
              </div>
            </div>

            {/* Review text */}
            {review.text ? (
              <p
                style={{
                  fontSize:   "0.9rem",
                  color:      "var(--color-text)",
                  margin:     0,
                  lineHeight: 1.65,
                }}
              >
                {review.text}
              </p>
            ) : (
              /* Rating-only review (no text) */
              <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: 0, fontStyle: "italic" }}>
                {t("noText")}
              </p>
            )}

            <ReviewReply reviewId={review.id} initial={review.review_replies?.text ?? null} />
            <div><ReportButton professionalId={professionalId} professionalName={locale === "en" ? "In your profile" : "Στο προφίλ σου"} userId={userId} reviewId={review.id} /></div>
          </div>
        );
      })}

    </div>
  );
}
