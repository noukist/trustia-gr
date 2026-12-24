// =============================================================
// components/booking/SimilarProfessionals.tsx
// =============================================================
// Server component. Under a booking that got a "no" or no answer:
// up to 3 others of the same category nearby, those free at the same
// time first. Who takes requests online gets the same one with a press;
// for the rest the profile opens.
//
// Data: similar_professionals() in migration 031.
// =============================================================

import { placeName } from "@/lib/places";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import Button from "@/components/ui/Button";
import DemoLabel from "@/components/ui/DemoLabel";
import { formatter } from "@/lib/format";
import Rating from "@/components/ui/Rating";
import SendToAnotherButton from "./SendToAnotherButton";

interface Similar {
  id: string; slug: string; first_name: string; last_name: string; avatar_url: string | null;
  city: string | null; rating: number | null; review_count: number | null;
  distance_km: number | null; is_free: boolean; can_send: boolean;
}

export default async function SimilarProfessionals({ bookingId, categoryId, time, locale, dayPassed = false, onlyIfFound = false }: {
  bookingId:  string;
  /** null when the professional is hidden: the link then goes to all services */
  categoryId: string | null;
  /** "10:00", or null for a booking without an hour */
  time:       string | null;
  locale:     string;
  /** The day is over: no "free then" and no sending the same day again, only the profiles */
  dayPassed?: boolean;
  /** Another time is proposed: others are an extra, so an empty answer is not worth a line */
  onlyIfFound?: boolean;
}) {
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  const fmt = formatter(locale === "en");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("similar_professionals", { p_booking_id: bookingId });
  if (error) console.error("[SimilarProfessionals]", error.message);
  const found = (data ?? []) as Similar[];
  if (onlyIfFound && found.length === 0) return null;

  return (
    <div style={{ padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)" }}>
      <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.5, color: "var(--color-text)" }}>
        <strong>
          {found.length > 0
            ? say("Μπορούν να σε βοηθήσουν κοντά σου", "These professionals nearby can help")
            : say("Δεν βρήκαμε άλλον της ίδιας κατηγορίας κοντά.", "We found nobody else in this category nearby.")}
        </strong>
      </p>

      {found.length > 0 && (
        <ul style={{ listStyle: "none", margin: "0.75rem 0 0", padding: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {found.map((pro) => (
            <li
              key={pro.id}
              style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.625rem 0.75rem",
                padding: "0.75rem 0.875rem", borderRadius: "10px", backgroundColor: "var(--color-bg)", border: "1px solid var(--color-border)",
              }}
            >
              <Link href={`/professional/${pro.slug}?trade=${categoryId}`} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "0.25rem", textDecoration: "none", color: "var(--color-text)" }}>
                <span>
                  <strong style={{ display: "block", fontSize: "0.9rem", color: "var(--color-primary-text)" }}>{pro.first_name} {pro.last_name} <DemoLabel id={pro.id} /></strong>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    <Rating rating={pro.rating} count={pro.review_count} look="line" /> ·{" "}
                    {pro.city && placeName(pro.city, locale)}
                    {pro.distance_km ? ` · ${fmt.distance(pro.distance_km)}` : ""}
                  </span>
                </span>
                {pro.is_free && !dayPassed && (
                  <span style={{ padding: "0.2rem 0.625rem", borderRadius: "var(--radius-full)", backgroundColor: "var(--color-primary-bg)", color: "var(--color-primary-text)", fontSize: "0.775rem", fontWeight: 700 }}>
                    {time ? say(`Ελεύθερη ώρα στις ${time}`, `Free at ${time}`) : say("Δουλεύει αυτή τη μέρα", "Works that day")}
                  </span>
                )}
              </Link>
              {pro.can_send && !dayPassed
                ? <SendToAnotherButton bookingId={bookingId} professionalId={pro.id} name={`${pro.first_name} ${pro.last_name}`} />
                : <Button size="sm" variant="outline" href={`/professional/${pro.slug}?trade=${categoryId}`}>{say("Δες το προφίλ", "See the profile")}</Button>}
            </li>
          ))}
        </ul>
      )}

      <Link
        href={categoryId ? `/services?category=${categoryId}` : "/services"}
        style={{ display: "inline-block", marginTop: "0.75rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary-text)" }}
      >
        {categoryId ? say("Δες όλους της κατηγορίας", "See everyone in this category") : say("Δες όλους τους επαγγελματίες", "See all professionals")}
      </Link>
    </div>
  );
}
