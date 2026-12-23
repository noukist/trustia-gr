// =============================================================
// components/home/BeforeAfter.tsx
// =============================================================
// The same room before and after the painter, one picture over the
// other. Dragging the line uncovers the second one.
//
// The handle is a real range input, so it works with a finger, a
// mouse and the arrow keys. Both pictures are computer renders of one
// invented room, seen by the same camera, and the text says so. They
// are not photos of a professional's work.
// =============================================================

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function BeforeAfter() {
  const t = useTranslations("home");
  const [at, setAt] = useState(50); // where the line stands, % from the left

  return (
    <section style={{ backgroundColor: "var(--color-bg-light)", padding: "4.5rem 1.5rem" }}>
      <style>{`
        .ba { max-width: 1200px; margin: 0 auto; display: grid; gap: 1.5rem 3rem; align-items: center; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
        .ba h2 { font-size: clamp(1.5rem, 3vw, 2rem); font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; color: var(--color-text); margin: 0 0 0.5rem; }
        .ba p { margin: 0 0 1.25rem; line-height: 1.6; color: var(--color-text-muted); }
        .ba-link { display: inline-block; padding: 0.6875rem 1.25rem; border-radius: 10px; background: var(--color-primary); color: #fff; font-weight: 700; text-decoration: none; }
        .ba-frame { position: relative; aspect-ratio: 16 / 10; border-radius: 16px; overflow: hidden; }
        .ba-frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .ba-tag { position: absolute; top: 0.875rem; padding: 0.3125rem 0.75rem; border-radius: 999px; background: #fff; color: var(--color-text); font-size: 0.8125rem; font-weight: 700; }
        .ba-line { position: absolute; top: 0; bottom: 0; width: 4px; margin-left: -2px; background: #fff; pointer-events: none; }
        .ba-knob { position: absolute; top: 50%; left: 50%; width: 48px; height: 48px; margin: -24px; border-radius: 50%; background: #fff; color: var(--color-primary); display: grid; place-items: center; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2); }
        .ba-frame input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize; touch-action: pan-y; }
        .ba-frame input:focus-visible ~ .ba-line .ba-knob { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        @media (max-width: 820px) { .ba { grid-template-columns: minmax(0, 1fr); } }
      `}</style>

      <div className="ba">
        <div>
          <h2>{t("baTitle")}</h2>
          <p>{t("baText")}</p>
          <Link href="/services?category=renovation" className="ba-link">{t("baLink")}</Link>
        </div>

        <div className="ba-frame">
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
          <img src="/img/room-after.webp" alt={t("baAfterAlt")} loading="lazy" decoding="async" />
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
          <img src="/img/room-before.webp" alt={t("baBeforeAlt")} loading="lazy" decoding="async" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
          <span className="ba-tag" style={{ left: "0.875rem", opacity: at > 18 ? 1 : 0 }}>{t("baBefore")}</span>
          <span className="ba-tag" style={{ right: "0.875rem", opacity: at < 82 ? 1 : 0 }}>{t("baAfter")}</span>
          <input type="range" min={0} max={100} value={at} aria-label={t("baSlider")} onChange={(e) => setAt(Number(e.target.value))} />
          <div className="ba-line" style={{ left: `${at}%` }}>
            <span className="ba-knob">
              <svg width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2L2 8l6 6M18 2l6 6-6 6" /></svg>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
