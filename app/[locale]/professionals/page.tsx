// =============================================================
// app/[locale]/professionals/page.tsx
// =============================================================
// Professional recruitment landing page.
// No auth required — fully public.
//
// i18n: all sub-components are sync Server Components that call
// useTranslations("professionals") directly.
// The price cards are in components/professionals/PlanCards.tsx.
//
// SECTIONS
//   1. Hero          — headline, value props, primary CTA
//   2. Comparison    — vs "Commission Platforms" table
//   3. Pricing       — three tiers × three plans
//   4. How it works  — 4-step process for professionals
//   5. Features grid — 2 × 3 feature cards
//   6. Final CTA     — repeat signup prompt
// =============================================================

import ObjectPicture from "@/components/three/ObjectPicture";
import React       from "react";
import type { Metadata } from "next";
import { use } from "react";
import { useTranslations } from "next-intl";
import { Check, X, ArrowRight } from "lucide-react";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

import PlanCards from "@/components/professionals/PlanCards";
import WorkbenchStory from "@/components/professionals/WorkbenchStory";
import BeforeAfterSlider from "@/components/ui/BeforeAfterSlider";
import PictureGroup from "@/components/three/PictureGroup";
import { getCategories } from "@/lib/categories-server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "professionals" });
  return {
    title: t("heroHeadline1"),  // layout adds "| Trustia.gr"
    description: t("heroSub"),
  };
}

// ── Section wrapper ───────────────────────────────────────────
function Section({
  children,
  style,
  id,
}: {
  children: React.ReactNode;
  style?:   React.CSSProperties;
  id?:      string;
}) {
  return (
    <section
      id={id}
      style={{
        padding: "5rem 1.5rem",
        ...style,
      }}
    >
      <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
        {children}
      </div>
    </section>
  );
}

function SectionHeading({
  label,
  title,
  sub,
}: {
  label?: string;
  title:  string;
  sub?:   string;
}) {
  return (
    <div style={{ textAlign: "center", marginBottom: "3rem" }}>
      {label && (
        <p
          style={{
            display:         "inline-block",
            backgroundColor: "var(--color-primary-bg)",
            color:           "var(--color-primary-text)",
            borderRadius:    "999px",
            padding:         "0.25rem 1rem",
            fontSize:        "0.8125rem",
            fontWeight:      700,
            textTransform:   "uppercase",
            letterSpacing:   "0.07em",
            marginBottom:    "0.875rem",
          }}
        >
          {label}
        </p>
      )}
      <h2
        style={{
          fontSize:   "clamp(1.5rem, 4vw, 2.25rem)",
          fontWeight: 800,
          color:      "var(--color-text)",
          margin:     sub ? "0 0 0.75rem" : "0",
          lineHeight: 1.2,
        }}
      >
        {title}
      </h2>
      {sub && (
        <p
          style={{
            fontSize:   "1.0625rem",
            color:      "var(--color-text-muted)",
            maxWidth:   "560px",
            margin:     "0 auto",
            lineHeight: 1.6,
          }}
        >
          {sub}
        </p>
      )}
    </div>
  );
}

// =============================================================
// 1. HERO
// =============================================================
function Hero() {
  const t = useTranslations("professionals");
  const count = use(getCategories()).length;
  return (
    <section
      style={{
        background:    "linear-gradient(145deg, var(--color-deep) 0%, var(--color-primary-dark) 100%)",
        padding:       "5rem 1.5rem 4rem",
        color:         "#fff",
        position:      "relative",
        overflow:      "hidden",
      }}
    >
      {/* Background decorative circles */}
      <div
        aria-hidden="true"
        style={{
          position:        "absolute",
          top:             "-80px",
          right:           "-80px",
          width:           "300px",
          height:          "300px",
          borderRadius:    "50%",
          backgroundColor: "rgba(255,255,255,0.05)",
          pointerEvents:   "none",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position:        "absolute",
          bottom:          "-60px",
          left:            "-60px",
          width:           "220px",
          height:          "220px",
          borderRadius:    "50%",
          backgroundColor: "rgba(255,255,255,0.04)",
          pointerEvents:   "none",
        }}
      />

      <div className="hero-split" style={{ position: "relative" }}>
       <div>
        {/* Badge */}
        <span
          style={{
            display:        "inline-block",
            backgroundColor: "rgba(255,255,255,0.1)",
            border:          "1px solid rgba(255,255,255,0.3)",
            borderRadius:    "999px",
            padding:         "0.3rem 1rem",
            fontSize:        "0.8125rem",
            fontWeight:      600,
            marginBottom:    "1.25rem",
            backdropFilter:  "blur(4px)",
          }}
        >
          {t("heroBadge", { count })}
        </span>

        {/* Headline */}
        <h1
          style={{
            fontSize:      "clamp(2rem, 6vw, 3.25rem)",
            fontWeight:    900,
            lineHeight:    1.1,
            margin:        "0 0 1.25rem",
            letterSpacing: "-0.02em",
          }}
        >
          {t("heroHeadline1")}
          <br />
          <span style={{ color: "color-mix(in srgb, var(--color-primary-light) 22%, white)" }}>{t("heroHeadline2")}</span>
        </h1>

        {/* Value props */}
        <p
          style={{
            fontSize:   "clamp(1rem, 2.5vw, 1.25rem)",
            lineHeight: 1.6,
            opacity:    0.95,
            margin:     "0 0 2.25rem",
          }}
        >
          {t("heroPropLine")}
          <br />
          {t("heroKeepLine")}
        </p>

        {/* CTAs */}
        <div
          className="hero-row"
          style={{
            gap:            "0.875rem",
            flexWrap:       "wrap",
          }}
        >
          <Link
            href="/register/professional"
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.5rem",
              padding:         "0.9375rem 2rem",
              backgroundColor: "var(--color-accent)",
              color:           "var(--color-on-accent)",
              borderRadius:    "12px",
              fontWeight:      800,
              fontSize:        "1.0625rem",
              textDecoration:  "none",
              boxShadow:       "0 4px 20px rgba(0,0,0,0.25)",
            }}
          >
            {t("heroBtn")}
            <ArrowRight size={18} />
          </Link>

          <Link
            href="#pricing"
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.4rem",
              padding:         "0.9375rem 1.75rem",
              backgroundColor: "rgba(255,255,255,0.12)",
              border:          "1.5px solid rgba(255,255,255,0.35)",
              color:           "#fff",
              borderRadius:    "12px",
              fontWeight:      600,
              fontSize:        "1rem",
              textDecoration:  "none",
            }}
          >
            {t("heroPricingLink")}
          </Link>
        </div>

        {/* Social proof strip */}
        <div
          className="hero-row"
          style={{
            gap:            "2rem",
            flexWrap:       "wrap",
            marginTop:      "2.5rem",
            opacity:        0.95,
          }}
        >
          {[
            { n: String(count), label: t("heroStat1Label") },
            { n: "0%",  label: t("heroStat2Label") },
            { n: "6",   label: t("heroStat3Label") },
          ].map(({ n, label }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <p style={{ fontSize: "1.75rem", fontWeight: 800, margin: 0, lineHeight: 1 }}>{n}</p>
              <p style={{ fontSize: "0.8rem", margin: "0.2rem 0 0", opacity: 0.95 }}>{label}</p>
            </div>
          ))}
        </div>
       </div>
       <PictureGroup main="toolbox" left="phone" right="star" />
      </div>
    </section>
  );
}

// =============================================================
// 2. COMPARISON TABLE
// =============================================================
function ComparisonSection() {
  const t = useTranslations("professionals");

  // Build rows inside the component so t() is available
  const rows = [
    { label: t("compRow1Label"), them: t("compRow1Them"), us: t("compRow1Us") },
    { label: t("compRow2Label"), them: t("compRow2Them"), us: t("compRow2Us") },
    { label: t("compRow3Label"), them: t("compRow3Them"), us: t("compRow3Us") },
    { label: t("compRow4Label"), them: t("compRow4Them"), us: t("compRow4Us") },
  ];

  const headerCell: React.CSSProperties = {
    padding:    "0.875rem 1.25rem",
    fontWeight: 700,
    fontSize:   "0.9375rem",
    textAlign:  "center",
  };

  return (
    <Section style={{ backgroundColor: "var(--color-bg-light)" }}>
      <SectionHeading
        label={t("compLabel")}
        title={t("compTitle")}
        sub={t("compSub")}
      />

      {/* .compare-table (globals.css) makes all three columns fit on a phone */}
      <div className="compare-table" style={{ overflowX: "auto" }}>
        <table
          style={{
            width:           "100%",
            borderCollapse:  "separate",
            borderSpacing:   0,
            backgroundColor: "var(--color-bg-elevated)",
            borderRadius:    "16px",
            overflow:        "hidden",
            border:          "1.5px solid var(--color-border)",
            fontSize:        "0.9rem",
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  ...headerCell,
                  textAlign:       "left",
                  backgroundColor: "var(--color-bg-light)",
                  color:           "var(--color-text-muted)",
                  borderBottom:    "1.5px solid var(--color-border)",
                  width:           "40%",
                }}
              >
                &nbsp;
              </th>
              {/* Generic competitor column */}
              <th
                style={{
                  ...headerCell,
                  backgroundColor: "var(--color-danger-bg)",
                  color:           "var(--color-danger-text)",
                  borderBottom:    "1.5px solid var(--color-border)",
                  borderLeft:      "1px solid var(--color-border)",
                }}
              >
                {t("compThemHeader")}
                <br />
                <span style={{ fontWeight: 400, fontSize: "0.75rem" }}>
                  {t("compThemSub")}
                </span>
              </th>
              {/* Trustia column */}
              <th
                style={{
                  ...headerCell,
                  backgroundColor: "var(--color-primary-fill)",
                  color:           "#fff",
                  borderBottom:    "1.5px solid var(--color-primary)",
                  borderLeft:      "1px solid rgba(255,255,255,0.2)",
                }}
              >
                {t("compUsHeader")}
                <br />
                <span style={{ fontWeight: 400, fontSize: "0.75rem" }}>
                  {t("compUsSub")}
                </span>
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.map((row, i) => (
              <tr
                key={i}
                style={{
                  backgroundColor: i % 2 === 0 ? "var(--color-bg-elevated)" : "var(--color-bg-light)",
                }}
              >
                {/* Row label */}
                <td
                  style={{
                    padding:      "0.875rem 1.25rem",
                    fontWeight:   600,
                    color:        "var(--color-text)",
                    borderBottom: i < rows.length - 1 ? "1px solid var(--color-border)" : "none",
                  }}
                >
                  {row.label}
                </td>

                {/* Them (bad) */}
                <td
                  style={{
                    padding:      "0.875rem 1.25rem",
                    textAlign:    "center",
                    color:        "var(--color-danger-text)",
                    borderBottom: i < rows.length - 1 ? "1px solid var(--color-border)" : "none",
                    borderLeft:   "1px solid var(--color-border)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem" }}>
                    <X size={15} style={{ flexShrink: 0, color: "var(--color-danger-text)" }} />
                    {row.them}
                  </span>
                </td>

                {/* Us (good) */}
                <td
                  style={{
                    padding:         "0.875rem 1.25rem",
                    textAlign:       "center",
                    fontWeight:      700,
                    color:           "var(--color-success-text)",
                    backgroundColor: i % 2 === 0 ? "var(--color-success-bg)" : "var(--color-success-bg)",
                    borderBottom:    i < rows.length - 1 ? "1px solid var(--color-success-border)" : "none",
                    borderLeft:      "1px solid var(--color-success-border)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem" }}>
                    <Check size={15} style={{ flexShrink: 0, color: "var(--color-success-text)" }} />
                    {row.us}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p
        style={{
          textAlign: "center",
          fontSize:  "0.8125rem",
          color:     "var(--color-text-muted)",
          marginTop: "1.25rem",
        }}
      >
        {t("compFootnote")}
      </p>
    </Section>
  );
}

// =============================================================
// 3. PRICING
// =============================================================
function PricingSection() {
  const t = useTranslations("professionals");

  return (
    <Section id="pricing">
      {/* Free trial banner */}
      <div
        style={{
          background:   "linear-gradient(90deg, var(--color-primary-dark) 0%, var(--color-primary-fill) 100%)",
          borderRadius: "14px",
          padding:      "1.125rem 1.5rem",
          textAlign:    "center",
          color:        "#fff",
          marginBottom: "2.5rem",
          fontSize:     "1.0625rem",
          fontWeight:   700,
        }}
      >
        {t("pricingBanner")}
        <span
          style={{
            display:         "inline-block",
            marginLeft:      "0.75rem",
            backgroundColor: "rgba(0,0,0,0.18)",
            borderRadius:    "999px",
            padding:         "0.15rem 0.75rem",
            fontSize:        "0.8125rem",
            fontWeight:      500,
          }}
        >
          {t("pricingBannerNote")}
        </span>
      </div>

      <SectionHeading
        label={t("pricingLabel")}
        title={t("pricingIntroTitle")}
        sub={t("pricingIntroSub")}
      />

      {/* Selectable 3, 6 or 12 months */}
      <PlanCards />

      {/* Founding member note */}
      <div
        style={{
          display:         "flex",
          alignItems:      "center",
          justifyContent:  "center",
          gap:             "0.625rem",
          backgroundColor: "color-mix(in srgb, var(--color-accent) 8%, transparent)",
          border:          "1.5px solid color-mix(in srgb, var(--color-accent) 35%, transparent)",
          borderRadius:    "12px",
          padding:         "1rem 1.5rem",
          maxWidth:        "580px",
          margin:          "0 auto",
        }}
      >
        <div style={{ flexShrink: 0 }}><ObjectPicture name="trophy" size={56} /></div>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--color-warning-text)", fontWeight: 600, lineHeight: 1.4 }}>
          {t("pricingFoundingNote")}
        </p>
      </div>
    </Section>
  );
}

// =============================================================
// 4. HOW IT WORKS
// =============================================================
function HowItWorksSection() {
  const t = useTranslations("professionals");

  const steps = [
    { n: "1", picture: "list", title: t("step1Title"), desc: t("step1Desc") },
    { n: "2", picture: "idcard", title: t("step2Title"), desc: t("step2Desc") },
    { n: "3", picture: "phone", title: t("step3Title"), desc: t("step3Desc") },
    { n: "4", picture: "coins", title: t("step4Title"), desc: t("step4Desc") },
  ];

  return (
    <Section style={{ backgroundColor: "var(--color-bg-light)" }}>
      <SectionHeading
        label={t("stepsLabel")}
        title={t("stepsTitle")}
      />

      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap:                 "1.5rem",
        }}
      >
        {steps.map((step, idx) => (
          <div
            key={step.n}
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              borderRadius:    "14px",
              padding:         "1.75rem",
              border:          "1.5px solid var(--color-border)",
              position:        "relative",
            }}
          >
            {/* Step number */}
            <div
              style={{
                width:           "36px",
                height:          "36px",
                borderRadius:    "10px",
                backgroundColor: "var(--color-primary-fill)",
                color:           "#fff",
                fontWeight:      800,
                fontSize:        "1rem",
                display:         "flex",
                alignItems:      "center",
                justifyContent:  "center",
                marginBottom:    "1rem",
              }}
            >
              {step.n}
            </div>

            {/* Connector arrow (except last) */}
            {idx < steps.length - 1 && (
              <div
                aria-hidden="true"
                className="hidden lg:block"
                style={{
                  position: "absolute",
                  top:      "2.25rem",
                  right:    "-0.875rem",
                  color:    "var(--color-border)",
                  fontSize: "1.25rem",
                  zIndex:   1,
                }}
              >
                →
              </div>
            )}

            <div style={{ marginBottom: "0.75rem" }}><ObjectPicture name={step.picture} size={88} /></div>
            <h3
              style={{
                fontWeight: 700,
                fontSize:   "1rem",
                color:      "var(--color-text)",
                margin:     "0 0 0.5rem",
              }}
            >
              {step.title}
            </h3>
            <p
              style={{
                fontSize:   "0.875rem",
                color:      "var(--color-text-muted)",
                lineHeight: 1.6,
                margin:     0,
              }}
            >
              {step.desc}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}

// =============================================================
// HOW A NAME IS BUILT: from an empty page to one people trust
// =============================================================
function StartSection() {
  const t = useTranslations("professionals");
  return (
    <section className="room-section">
      <div className="room-head">
        <h2>{t("benchTitle")}</h2>
        <p>{t("benchIntro")}</p>
      </div>
      <WorkbenchStory />
      <p className="room-note">{t("benchNote")}</p>
    </section>
  );
}

// =============================================================
// YOUR WORK: the before/after gallery every profile can have
// =============================================================
function WorkSection() {
  const t = useTranslations("professionals");
  return (
    <Section style={{ backgroundColor: "var(--color-bg-light)" }}>
      <div className="pro-work">
        <div>
          <h2>{t("workTitle")}</h2>
          <p>{t("workText")}</p>
          <small>{t("workNote")}</small>
        </div>
        <BeforeAfterSlider before="/img/room/stage-0.webp" after="/img/room/stage-5.webp"
          phone={{ before: "/img/room/stage-0-small.webp", after: "/img/room/stage-5-small.webp" }}
          beforeAlt={t("workBefore")} afterAlt={t("workAfter")} />
      </div>
    </Section>
  );
}

// =============================================================
// 5. FEATURES GRID
// =============================================================
function FeaturesSection() {
  const t = useTranslations("professionals");

  const features = [
    { picture: "phone", title: t("feat1Title"), desc: t("feat1Desc") },
    { picture: "star", title: t("feat2Title"), desc: t("feat2Desc") },
    { picture: "calendar", title: t("feat3Title"), desc: t("feat3Desc") },
    { picture: "idcard", title: t("feat4Title"), desc: t("feat4Desc") },
    { picture: "chart", title: t("feat5Title"), desc: t("feat5Desc") },
    { picture: "lock", title: t("feat6Title"), desc: t("feat6Desc") },
  ];

  return (
    <Section>
      <SectionHeading
        label={t("featLabel")}
        title={t("featTitle")}
      />

      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap:                 "1.125rem",
        }}
      >
        {features.map((f) => (
          <div
            key={f.title}
            style={{
              display:         "flex",
              gap:             "1rem",
              padding:         "1.375rem",
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px solid var(--color-border)",
              borderRadius:    "12px",
              alignItems:      "flex-start",
            }}
          >
            <div style={{ flexShrink: 0 }}><ObjectPicture name={f.picture} size={64} /></div>
            <div>
              <h3
                style={{
                  fontWeight: 700,
                  fontSize:   "0.9375rem",
                  color:      "var(--color-text)",
                  margin:     "0 0 0.375rem",
                }}
              >
                {f.title}
              </h3>
              <p
                style={{
                  fontSize:   "0.8375rem",
                  color:      "var(--color-text-muted)",
                  lineHeight: 1.55,
                  margin:     0,
                }}
              >
                {f.desc}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

// =============================================================
// 6. FINAL CTA
// =============================================================
function FinalCTA() {
  const t = useTranslations("professionals");
  return (
    <section
      style={{
        background:  "linear-gradient(145deg, var(--color-deep) 0%, var(--color-primary-dark) 100%)",
        padding:     "5rem 1.5rem",
        textAlign:   "center",
        color:       "#fff",
      }}
    >
      <div style={{ maxWidth: "560px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="toolbox" size={128} /></div>
        <h2
          style={{
            fontSize:   "clamp(1.75rem, 5vw, 2.5rem)",
            fontWeight: 900,
            margin:     "0 0 1rem",
            lineHeight: 1.15,
          }}
        >
          {t("finalCtaTitle")}
        </h2>
        <p
          style={{
            fontSize:   "1.0625rem",
            opacity:    0.95,
            margin:     "0 0 2rem",
            lineHeight: 1.6,
          }}
        >
          {t("finalCtaDesc1")}
          <br />
          {t("finalCtaDesc2")}
        </p>

        <Link
          href="/register/professional"
          style={{
            display:         "inline-flex",
            alignItems:      "center",
            gap:             "0.625rem",
            padding:         "1rem 2.25rem",
            backgroundColor: "var(--color-accent)",
            color:           "var(--color-on-accent)",
            borderRadius:    "12px",
            fontWeight:      800,
            fontSize:        "1.125rem",
            textDecoration:  "none",
            boxShadow:       "0 6px 24px rgba(0,0,0,0.3)",
            marginBottom:    "1rem",
          }}
        >
          {t("finalCtaBtn")}
          <ArrowRight size={20} />
        </Link>

        <p style={{ opacity: 0.92, fontSize: "0.8125rem", margin: "0.75rem 0 0" }}>
          {t("finalCtaNote")}
        </p>
      </div>
    </section>
  );
}

// =============================================================
// PAGE EXPORT
// =============================================================
export default async function ProfessionalsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main>
      <Hero />
      <ComparisonSection />
      <StartSection />
      <PricingSection />
      <WorkSection />
      <HowItWorksSection />
      <FeaturesSection />
      <FinalCTA />
    </main>
  );
}
