// =============================================================
// components/home/ProCTA.tsx
// =============================================================
// Professional recruitment call-to-action section.
// Server Component — no client JS.
//
// Design:
//   - Dark teal gradient background (mirrors hero but darker)
//   - Decorative circle in top-right corner
//   - Left block: heading + feature pills with check icons
//   - Right block: gold CTA button + small trust note
//   - On mobile: stacks vertically, button centred
//
// PRD reference:
//   Section 4.4 — free period (6 months, 12 for the first 150), Τιμή Γνωριμίας founding price
//   Section 3   — Feature entitlements (vacation, portfolio, invitations)
// =============================================================

import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, Check } from "lucide-react";
import Button from "@/components/ui/Button";
import { formatter } from "@/lib/format";
import { annualOf } from "@/lib/pricing";
import { getPlans } from "@/lib/prices-server";

export default async function ProCTA() {
  const t = await getTranslations("home");
  // Per month on the annual plan, cheapest and dearest price group
  const monthly = Object.values(annualOf(await getPlans()).perMonth);
  const { price } = formatter((await getLocale()) === "en");
  const from = price(Math.min(...monthly)), to = price(Math.max(...monthly));

  const FEATURES = [
    t("proFeat1"),
    t("proFeat2"),
    t("proFeat3", { price: from }),
    t("proFeat4"),
  ];
  return (
    <section
      style={{
        position: "relative",
        overflow: "hidden",
        // Slightly darker gradient than the hero for visual separation
        background: "linear-gradient(135deg, color-mix(in srgb, var(--color-deep) 70%, black) 0%, var(--color-deep) 45%, color-mix(in srgb, var(--color-deep) 85%, var(--color-primary-dark)) 100%)",
        padding: "5rem 1.5rem",
      }}
    >
      {/* Decorative circle — top-right, CSS only */}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "-80px",
          right: "-80px",
          width: "360px",
          height: "360px",
          borderRadius: "50%",
          background: "rgba(255,255,255,0.04)",
          pointerEvents: "none",
        }}
      />

      {/* Accent horizontal rule at the very top of the section */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          transform: "translateX(-50%)",
          width: "80px",
          height: "3px",
          backgroundColor: "var(--color-accent)",
          borderRadius: "0 0 4px 4px",
        }}
      />

      <div
        style={{
          maxWidth: "1100px",
          margin: "0 auto",
          position: "relative",
          zIndex: 1,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "2.5rem",
          justifyContent: "space-between",
        }}
      >
        {/* ── Left: text + feature list ── */}
        <div style={{ flex: "1 1 340px", maxWidth: "580px" }}>
          {/* Eyebrow label */}
          <p
            style={{
              fontSize: "0.8rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.12em",
              color: "var(--color-accent-light)",
              margin: "0 0 0.75rem",
            }}
          >
            {t("proEyebrow")}
          </p>

          {/* Heading */}
          <h2
            style={{
              fontSize: "clamp(1.6rem, 4vw, 2.5rem)",
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
              margin: "0 0 1.25rem",
            }}
          >
            {t("proCtaTitle")}
          </h2>

          {/* Sub-heading */}
          <p
            style={{
              fontSize: "1rem",
              color: "rgba(255,255,255,0.85)",
              lineHeight: 1.65,
              margin: "0 0 1.75rem",
              maxWidth: "460px",
            }}
          >
            {t("proSub")}
          </p>

          {/* Feature pills */}
          <ul
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.625rem",
              listStyle: "none",
              padding: 0,
              margin: 0,
            }}
          >
            {FEATURES.map((feat) => (
              <li
                key={feat}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.375rem",
                  backgroundColor: "rgba(255,255,255,0.1)",
                  border: "1px solid rgba(255,255,255,0.18)",
                  borderRadius: "99px",
                  padding: "0.35rem 0.875rem",
                  fontSize: "0.8375rem",
                  fontWeight: 600,
                  color: "rgba(255,255,255,0.92)",
                }}
              >
                {/* Small accent-coloured check icon */}
                <Check
                  size={13}
                  strokeWidth={3}
                  style={{ color: "var(--color-accent-light)", flexShrink: 0 }}
                />
                {feat}
              </li>
            ))}
          </ul>
        </div>

        {/* ── Right: CTA block ── */}
        <div
          style={{
            flex: "0 1 auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "1rem",
            textAlign: "center",
          }}
        >
          {/* Gold CTA button
              NOTE: ArrowRight is inlined as children (not the `icon` prop)
              because ProCTA is a Server Component and React cannot serialize
              a function reference across the server→client boundary. Passing
              JSX *elements* (children) is always safe. */}
          <Button
            variant="secondary"
            size="lg"
            href="/register/professional"
            style={{
              fontWeight: 800,
              letterSpacing: "-0.01em",
              boxShadow: "0 4px 24px color-mix(in srgb, var(--color-accent) 40%, transparent)",
            }}
          >
            {t("proBtn")}
            <ArrowRight size={20} strokeWidth={2.5} aria-hidden="true" />
          </Button>

          {/* Reassurance note */}
          <p
            style={{
              fontSize: "0.8rem",
              color: "rgba(255,255,255,0.78)",
              margin: 0,
              lineHeight: 1.5,
            }}
          >
            {t("proNoCard")}
            <br />
            {t("proFoundingLock")}
          </p>
        </div>
      </div>

      {/* ── Savings comparison widget ── */}
      {/* Shows concretely what professionals save vs commission platforms */}
      <div
        style={{
          maxWidth: "1100px",
          margin: "3rem auto 0",
          position: "relative",
          zIndex: 1,
          display: "flex",
          gap: "1rem",
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        {/* Commission platform card (bad) */}
        <div
          style={{
            flex: "1 1 220px",
            maxWidth: "280px",
            backgroundColor: "rgba(255,255,255,0.07)",
            border: "1px solid rgba(255,80,80,0.35)",
            borderRadius: "14px",
            padding: "1.25rem 1.5rem",
            textAlign: "center",
          }}
        >
          <p
            style={{
              fontSize: "0.8rem",
              fontWeight: 700,
              color: "#FFD0CB",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              margin: "0 0 0.5rem",
            }}
          >
            {t("proCompTitle")}
          </p>
          <p
            style={{
              fontSize: "1.625rem",
              fontWeight: 800,
              color: "#fff",
              margin: "0 0 0.25rem",
              letterSpacing: "-0.02em",
            }}
          >
            {t("proCompAmount")}
          </p>
          <p
            style={{
              fontSize: "0.8rem",
              color: "rgba(255,255,255,0.78)",
              margin: 0,
            }}
          >
            {t("proCompNote")}
          </p>
        </div>

        {/* VS divider */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: "0.875rem",
              fontWeight: 700,
              color: "rgba(255,255,255,0.7)",
              letterSpacing: "0.05em",
            }}
          >
            VS
          </span>
        </div>

        {/* Trustia card (good) */}
        <div
          style={{
            flex: "1 1 220px",
            maxWidth: "280px",
            backgroundColor: "transparent",
            border: "1.5px solid color-mix(in srgb, var(--color-accent) 60%, transparent)",
            borderRadius: "14px",
            padding: "1.25rem 1.5rem",
            textAlign: "center",
          }}
        >
          <p
            style={{
              fontSize: "0.8rem",
              fontWeight: 700,
              color: "var(--color-accent-light)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              margin: "0 0 0.5rem",
            }}
          >
            Trustia.gr ✓
          </p>
          <p
            style={{
              fontSize: "1.625rem",
              fontWeight: 800,
              color: "#fff",
              margin: "0 0 0.25rem",
              letterSpacing: "-0.02em",
            }}
          >
            {t("proTrustiaAmount", { from, to })}
          </p>
          <p
            style={{
              fontSize: "0.8rem",
              color: "rgba(255,255,255,0.8)",
              margin: 0,
            }}
          >
            {t("proTrustiaNote")}
          </p>
        </div>
      </div>
    </section>
  );
}
