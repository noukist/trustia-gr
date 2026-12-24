// =============================================================
// components/ui/Rating.tsx
// =============================================================
// The rating of a professional: stars, number, number of reviews.
//
// Without reviews there is nothing to rate, so there are no empty stars
// and no "0,0", which would read like a bad mark. Whoever joined in the
// last six months is called a new member; after that we only say that
// there are no reviews yet, because "new" would no longer be true.
//
// <Stars> alone is for one review.
// =============================================================

import { Sprout, Star } from "lucide-react";
import { useFormat } from "@/lib/format";
import { useSay } from "@/lib/say";

const NEW_FOR_DAYS = 183;
export const isNewMember = (joined: string): boolean =>
  Date.now() - new Date(joined).getTime() < NEW_FOR_DAYS * 86_400_000;

export function Stars({ rating, size = "0.875rem" }: { rating: number; size?: string }) {
  const say  = useSay();
  const full = Math.floor(rating);
  const half = rating - full >= 0.4 ? 1 : 0;
  return (
    <span
      role="img"
      aria-label={say(`${rating} από 5 αστέρια`, `${rating} out of 5 stars`)}
      style={{ color: "var(--color-accent-text)", fontSize: size, letterSpacing: "-1px" }}
    >
      {"★".repeat(full)}{half ? "½" : ""}{"☆".repeat(5 - full - half)}
    </span>
  );
}

export default function Rating({ rating, count, joined, look = "card" }: {
  rating: number | null;
  count:  number | null;
  /** When they registered. Unknown: never called new */
  joined?: string | null;
  /** `line` is one star and the number, for places with little room */
  look?:  "card" | "large" | "line";
}) {
  const say = useSay();
  const fmt = useFormat();
  const row = { display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: look === "line" ? "0.25rem" : "0.4rem" } as const;
  const small = look === "large" ? "0.875rem" : "0.775rem";

  if (!count || !rating) {
    const isNew = !!joined && isNewMember(joined);
    return (
      <span style={{ ...row, fontSize: look === "large" ? "0.9375rem" : small, fontWeight: 600, color: isNew ? "var(--color-primary-text)" : "var(--color-text-muted)" }}>
        {isNew && <Sprout size={look === "large" ? 18 : 14} aria-hidden="true" />}
        {isNew ? say("Νέο μέλος στο Trustia", "New to Trustia") : say("Χωρίς κριτικές ακόμα", "No reviews yet")}
      </span>
    );
  }

  return (
    <span style={row}>
      {look === "line"
        ? <Star size={13} aria-hidden="true" fill="currentColor" style={{ color: "var(--color-accent-text)" }} />
        : <Stars rating={rating} size={look === "large" ? "1.25rem" : undefined} />}
      <span style={{ fontWeight: look === "large" ? 700 : 600, fontSize: look === "large" ? "1.125rem" : "0.8125rem", color: "var(--color-text)" }}>
        {fmt.rating(rating)}
      </span>
      <span style={{ fontSize: small, color: "var(--color-text-muted)" }}>
        ({look === "line" ? count : fmt.count(count, ["κριτική", "κριτικές"], ["review", "reviews"])})
      </span>
    </span>
  );
}
