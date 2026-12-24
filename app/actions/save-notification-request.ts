// =============================================================
// app/actions/save-notification-request.ts
// =============================================================
// Server Action: persists an "alert me when pros arrive" request
// from the zero-results state on the services search page.
//
// TABLE: notification_requests, written only by the database function
//   request_alert() (migration 071). It holds the limits, and gives the
//   same answer for a new, a repeated and a refused request: otherwise
//   anybody could find out what the owner of an address is looking for.
// =============================================================

"use server";

import { areasOfPlace } from "@/lib/areas";
import { createClient } from "@/lib/supabase/server";

interface SaveNotificationRequestInput {
  email:       string;
  categoryId:  string;
  location:    string;
  /** The point of the location, when the search knows it */
  lat:         number | null;
  lng:         number | null;
  /** Language of the email that will follow */
  locale:      string;
}

/**
 * Saves a notification request to the DB.
 * The email itself leaves later, from the database (migration 071).
 * The form has its own text for an error, in the visitor's language.
 */
export async function saveNotificationRequest(
  input: SaveNotificationRequestInput,
): Promise<{ ok: boolean }> {
  const { email, categoryId } = input;
  const location = (input.location ?? "").trim();
  const known    = Number.isFinite(input.lat) && Number.isFinite(input.lng) && input.lat !== null && input.lng !== null;
  const lat      = known ? input.lat : null;
  const lng      = known ? input.lng : null;

  // ── Server-side validation ────────────────────────────────
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false };
  }
  if (!categoryId) {
    return { ok: false };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase.rpc("request_alert", {
      p_email:    email.trim(),
      p_category: categoryId,
      p_location: location, p_lat: lat, p_lng: lng,
      // Which of our areas the place stands for: the same rule as the search
      p_area_ids: location ? areasOfPlace({ name: location, lat, lng }) : [],
      p_locale:   input.locale === "en" ? "en" : "el",
    });
    if (error) throw error;

    return { ok: true };
  } catch (err) {
    console.error("[saveNotificationRequest] DB error:", err instanceof Error ? err.message : (err as { message?: string })?.message);
    return { ok: false };
  }
}
