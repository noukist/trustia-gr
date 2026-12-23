// =============================================================
// components/home/BeforeAfter.tsx
// =============================================================
// The same room before and after the renovation, with a line to drag
// (components/ui/BeforeAfterSlider.tsx). Both pictures are computer
// renders of one invented room, and the text says so. They are not
// photos of a professional's work.
// =============================================================

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import BeforeAfterSlider from "@/components/ui/BeforeAfterSlider";

export default function BeforeAfter() {
  const t = useTranslations("home");

  return (
    <section style={{ backgroundColor: "var(--color-bg-light)", padding: "4.5rem 1.5rem" }}>
      <style>{`
        .ba { max-width: 1200px; margin: 0 auto; display: grid; gap: 1.5rem 3rem; align-items: center; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
        .ba h2 { font-size: clamp(1.5rem, 3vw, 2rem); font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; color: var(--color-text); margin: 0 0 0.5rem; }
        .ba p { margin: 0 0 1.25rem; line-height: 1.6; color: var(--color-text-muted); }
        .ba-link { display: inline-block; padding: 0.6875rem 1.25rem; border-radius: 10px; background: var(--color-primary-fill); color: #fff; font-weight: 700; text-decoration: none; }
        @media (max-width: 820px) { .ba { grid-template-columns: minmax(0, 1fr); } }
      `}</style>

      <div className="ba">
        <div>
          <h2>{t("baTitle")}</h2>
          <p>{t("baText")}</p>
          <Link href="/services?category=renovation" className="ba-link">{t("baLink")}</Link>
        </div>

        <BeforeAfterSlider before="/img/room-before.webp" after="/img/room-after.webp" beforeAlt={t("baBeforeAlt")} afterAlt={t("baAfterAlt")} />
      </div>
    </section>
  );
}
