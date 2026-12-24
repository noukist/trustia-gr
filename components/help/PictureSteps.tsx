// =============================================================
// components/help/PictureSteps.tsx: numbered steps, a picture for each
// =============================================================
// One under the other, never a slider: people go back and forth between
// the phone's menu and the step they are at.
// The steps are in lib/help/, e.g. iphone-guide.ts.
// =============================================================

import type { PictureStep } from "@/lib/help/iphone-guide";

export default function PictureSteps({ steps, locale }: { steps: PictureStep[]; locale: string }) {
  const n = locale === "en" ? 1 : 0;
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "1.5rem", color: "var(--color-text)", lineHeight: 1.55 }}>
      {steps.map((s, i) => (
        <li key={s.picture} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", maxWidth: "340px" }}>
          <p style={{ margin: 0, display: "flex", gap: "0.625rem", fontSize: "0.9375rem", fontWeight: 600 }}>
            <span style={{ flexShrink: 0, width: "1.625rem", height: "1.625rem", borderRadius: "50%", display: "grid", placeItems: "center", fontSize: "0.875rem", backgroundColor: "var(--color-primary)", color: "var(--color-on-primary, #fff)" }}>{i + 1}</span>
            <span>{s.press[n]}</span>
          </p>
          {/* A small drawing or a screenshot, already the right size: nothing for next/image to do */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.picture} alt={s.alt[n]} width={320} height={240} loading="lazy" style={{ display: "block", width: "100%", height: "auto", borderRadius: "14px", border: "1px solid var(--color-border)" }} />
          {s.more && <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{s.more[n]}</p>}
        </li>
      ))}
    </ol>
  );
}
