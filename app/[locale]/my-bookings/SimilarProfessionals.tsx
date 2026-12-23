// =============================================================
// app/[locale]/my-bookings/SimilarProfessionals.tsx
// =============================================================
// Server component. Under a booking the professional could not take:
// says so kindly and offers up to 3 others of the same category
// nearby, those free at the same time first.
//
// Data: similar_professionals() in migration 024.
// =============================================================

import { Star } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

interface Similar {
  id: string; slug: string; first_name: string; last_name: string; avatar_url: string | null;
  city: string | null; rating: number | null; review_count: number | null;
  distance_km: number | null; is_free: boolean;
}

export default async function SimilarProfessionals({ bookingId, categoryId, time, locale }: {
  bookingId:  string;
  categoryId: string;
  /** "10:00", or null for a booking without an hour */
  time:       string | null;
  locale:     string;
}) {
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("similar_professionals", { p_booking_id: bookingId });
  if (error) console.error("[SimilarProfessionals]", error.message);
  const found = (data ?? []) as Similar[];

  return (
    <div style={{ padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)" }}>
      <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.5, color: "var(--color-text)" }}>
        <strong>{say("Ο επαγγελματίας δεν είναι διαθέσιμος.", "The professional is not available.")}</strong>{" "}
        {found.length > 0
          ? say("Ζήτησε κάποιον άλλον από την πλατφόρμα μας:", "Ask someone else on our platform:")
          : say("Δεν βρήκαμε άλλον της ίδιας κατηγορίας κοντά.", "We found nobody else of this category nearby.")}
      </p>

      {found.length > 0 && (
        <ul style={{ listStyle: "none", margin: "0.75rem 0 0", padding: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {found.map((pro) => (
            <li key={pro.id}>
              <Link
                href={`/professional/${pro.slug}`}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.375rem 0.75rem",
                  padding: "0.75rem 0.875rem", borderRadius: "10px", backgroundColor: "var(--color-bg)",
                  border: "1px solid var(--color-border)", textDecoration: "none", color: "var(--color-text)",
                }}
              >
                <span>
                  <strong style={{ display: "block", fontSize: "0.9rem" }}>{pro.first_name} {pro.last_name}</strong>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {!!pro.review_count && (
                      <>
                        <Star size={13} aria-hidden="true" fill="currentColor" style={{ color: "var(--color-accent)" }} />
                        {Number(pro.rating).toFixed(1)} ·{" "}
                      </>
                    )}
                    {pro.city}
                    {pro.distance_km ? ` · ${pro.distance_km} ${say("χλμ.", "km")}` : ""}
                  </span>
                </span>
                {pro.is_free && (
                  <span style={{ padding: "0.2rem 0.625rem", borderRadius: "var(--radius-full)", backgroundColor: "var(--color-primary-bg)", color: "var(--color-primary-dark)", fontSize: "0.775rem", fontWeight: 700 }}>
                    {time ? say(`Ελεύθερη ώρα στις ${time}`, `Free at ${time}`) : say("Δουλεύει αυτή τη μέρα", "Works that day")}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link
        href={`/services?category=${categoryId}`}
        style={{ display: "inline-block", marginTop: "0.75rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary)" }}
      >
        {say("Δες όλους της κατηγορίας", "See everyone in this category")}
      </Link>
    </div>
  );
}
