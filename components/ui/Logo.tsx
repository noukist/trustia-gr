// =============================================================
// components/ui/Logo.tsx
// =============================================================
// Brand logo: the name "trustia.gr" with the house as the dot of
// the i. The shapes live in lib/brand.ts; the colours follow the
// palette chosen in the admin panel.
//
// Props:
//   size        — "sm" | "md" | "lg"  (height of the logo)
//   onDark      — light letters, for the footer
//   linkToHome  — boolean (default true): wraps in <Link href="/">
//   onClick     — forwarded to the inner <Link>
// =============================================================

"use client";

import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { DOOR_PATH, GR_PATH, HOUSE_PATH, LOGO_HOUSE_MOVE, LOGO_VIEWBOX, NAME_PATH } from "@/lib/brand";

// Height in px; the width follows from the drawing (about 3.2 times the height)
const HEIGHT: Record<"sm" | "md" | "lg", number> = { sm: 36, md: 44, lg: 60 };

// ── Props ─────────────────────────────────────────────────────
interface LogoProps {
  size?:        "sm" | "md" | "lg";
  onDark?:      boolean;
  /** When true (default), the logo is a link to the homepage */
  linkToHome?:  boolean;
  /** Optional click handler — useful in drawer / modal contexts */
  onClick?:     () => void;
  className?:   string;
}

// ── Component ─────────────────────────────────────────────────
export default function Logo({
  size       = "md",
  onDark     = false,
  linkToHome = true,
  onClick,
  className,
}: LogoProps) {
  const locale  = useLocale();
  const letters = onDark ? "#ffffff" : "var(--color-heading)";
  const brand   = onDark ? "var(--color-primary-light)" : "var(--color-primary)";

  const drawing = (
    <svg
      viewBox={LOGO_VIEWBOX}
      height={HEIGHT[size]}
      role="img"
      aria-label="trustia.gr"
      style={{ display: "block", width: "auto", height: HEIGHT[size] }}
    >
      <path d={NAME_PATH} fill={letters} />
      <g transform={LOGO_HOUSE_MOVE}>
        <path d={HOUSE_PATH} fill={brand} stroke={brand} strokeWidth="5" strokeLinejoin="round" />
        <rect x="28" y="50" width="64" height="13" rx="2" fill="#fff" />
        <rect x="43" y="63" width="34" height="51.9" fill="var(--color-accent)" />
        <path d={DOOR_PATH} fill="#fff" />
        <circle cx="58" cy="90" r="2.3" fill="var(--color-primary-dark)" />
      </g>
      <path d={GR_PATH} fill={brand} />
    </svg>
  );

  if (linkToHome) {
    return (
      <Link
        href="/"
        aria-label={locale === "en" ? "trustia.gr, home" : "trustia.gr, αρχική"}
        onClick={onClick}
        className={className}
        style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
      >
        {drawing}
      </Link>
    );
  }

  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center" }}>
      {drawing}
    </span>
  );
}
