// =============================================================
// components/reviews/ReviewBadge.tsx
// =============================================================
// Where a review came from. A tap opens one sentence on what we know and
// what we do not. <details> works without JavaScript and with a keyboard.
// A review by somebody we know nothing about has no badge.
// =============================================================

import { ChevronDown } from "lucide-react";
import { useSay } from "@/lib/say";
import { reviewKind } from "@/lib/review-kinds";

const LOOK: Record<string, { bg: string; color: string; border: string }> = {
  verified: { bg: "var(--color-success-bg)", color: "var(--color-success-text)", border: "var(--color-success-border)" },
  asked:    { bg: "color-mix(in srgb, var(--color-accent) 10%, transparent)", color: "var(--color-accent-text)", border: "color-mix(in srgb, var(--color-accent) 30%, transparent)" },
  phone:    { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)", border: "var(--color-border)" },
};

export default function ReviewBadge({ type, counts = true, older = false, disagrees = false }: {
  type: string;
  /** false: a first review of a professional who now has enough reviews from bookings */
  counts?: boolean;
  /** The same customer has written a newer one, and only that one counts (migration 141) */
  older?: boolean;
  /** The professional said that the booked job never happened (migration 131) */
  disagrees?: boolean;
}) {
  const say = useSay();
  const kind = reviewKind(disagrees ? "denied" : type, say);
  if (!kind) return null;
  const look = LOOK[disagrees ? "phone" : type] ?? LOOK.asked;
  return (
    <details style={{ maxWidth: "100%", fontSize: "0.75rem" }}>
      <summary style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", minHeight: "24px", padding: "0.15rem 0.5rem", borderRadius: "6px", border: `1px solid ${look.border}`, backgroundColor: look.bg, color: look.color, fontWeight: 600, cursor: "pointer", listStyle: "none" }}>
        {kind.badge}<ChevronDown size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
      </summary>
      <p style={{ margin: "0.375rem 0 0", maxWidth: "320px", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text)" }}>
        {kind.meaning}
        {older && <> {say("Ο ίδιος πελάτης έγραψε και νεότερη. Στα αστέρια μετράει μόνο εκείνη.", "The same customer has written a newer one. Only that one counts in the stars.")}</>}
        {!counts && !older && <> {say("Δεν μετράει πια στα αστέρια, γιατί υπάρχουν αρκετές νεότερες.", "It no longer counts in the stars, because there are enough newer ones.")}</>}
      </p>
    </details>
  );
}
