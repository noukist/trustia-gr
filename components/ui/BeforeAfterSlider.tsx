// =============================================================
// components/ui/BeforeAfterSlider.tsx
// =============================================================
// Two pictures of the same place, one over the other. Dragging the
// line uncovers the second one. Used on the home page and for the
// before/after photos in a professional's gallery.
//
// The handle is a real range input, so it works with a finger, a
// mouse and the arrow keys.
// =============================================================

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

export default function BeforeAfterSlider({ before, after, beforeAlt, afterAlt, ratio = "16 / 10", phone }: {
  before:    string;
  after:     string;
  beforeAlt: string;
  afterAlt:  string;
  /** CSS aspect ratio of the frame; pictures are cropped to it */
  ratio?:    string;
  /** Smaller files of the same two pictures, for phones */
  phone?:    { before: string; after: string };
}) {
  const t = useTranslations("home");
  const [at, setAt] = useState(50); // where the line stands, % from the left

  return (
    <div className="ba-frame" style={{ aspectRatio: ratio }}>
      <picture>
        {phone && <source media="(max-width: 640px)" srcSet={phone.after} />}
        <img src={after} alt={afterAlt} loading="lazy" decoding="async" />
      </picture>
      <picture>
        {phone && <source media="(max-width: 640px)" srcSet={phone.before} />}
        <img src={before} alt={beforeAlt} loading="lazy" decoding="async" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      </picture>
      <span className="ba-tag" style={{ left: "0.875rem", opacity: at > 18 ? 1 : 0 }}>{t("baBefore")}</span>
      <span className="ba-tag" style={{ right: "0.875rem", opacity: at < 82 ? 1 : 0 }}>{t("baAfter")}</span>
      <input type="range" min={0} max={100} value={at} aria-label={t("baSlider")} onChange={(e) => setAt(Number(e.target.value))} />
      <div className="ba-line" style={{ left: `${at}%` }}>
        <span className="ba-knob">
          <svg width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2L2 8l6 6M18 2l6 6-6 6" /></svg>
        </span>
      </div>
    </div>
  );
}
