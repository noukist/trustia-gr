// =============================================================
// app/actions/save-notification-request.ts
// =============================================================
// Server Action: persists an "alert me when pros arrive" request
// from the zero-results state on the services search page.
//
// TABLE: notification_requests
//   INSERT is open to anon + authenticated via RLS policy
//   (migration 018_notification_requests.sql).
//
// DUPLICATES: a plain INSERT. The unique index is on lower(email) and
//   lower(location), which PostgREST cannot name in an upsert's
//   onConflict (PostgreSQL answers 42P10 and saves nothing). So the
//   index rejects a repeated request with 23505, and we count that
//   as success: the person is already on the list.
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

    const { error } = await supabase
      .from("notification_requests")
      .insert({
        email:       email.trim().toLowerCase(),
        category_id: categoryId,
        location, lat, lng,
        // Which of our areas the place stands for: the same rule as the search
        area_ids:    location ? areasOfPlace({ name: location, lat, lng }) : [],
        locale:      input.locale === "en" ? "en" : "el",
      });

    // 23505 = unique_violation: same email + category + location already saved
    if (error && error.code !== "23505") throw error;

    return { ok: true };
  } catch (err) {
    console.error("[saveNotificationRequest] DB error:", err);
    return { ok: false };
  }
}
