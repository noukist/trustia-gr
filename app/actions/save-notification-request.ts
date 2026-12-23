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

import { createClient } from "@/lib/supabase/server";

interface SaveNotificationRequestInput {
  email:       string;
  categoryId:  string;
  location:    string;
}

/**
 * Saves a notification request to the DB.
 * Returns `{ ok: true }` on success, `{ ok: false, message }` on error.
 */
export async function saveNotificationRequest(
  input: SaveNotificationRequestInput,
): Promise<{ ok: boolean; message?: string }> {
  const { email, categoryId, location } = input;

  // ── Server-side validation ────────────────────────────────
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Παρακαλώ εισάγετε έγκυρο email." };
  }
  if (!categoryId) {
    return { ok: false, message: "Λείπει η κατηγορία." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("notification_requests")
      .insert({
        email:       email.trim().toLowerCase(),
        category_id: categoryId,
        location:    (location ?? "").trim(),
      });

    // 23505 = unique_violation: same email + category + location already saved
    if (error && error.code !== "23505") throw error;

    return { ok: true };
  } catch (err) {
    console.error("[saveNotificationRequest] DB error:", err);
    return { ok: false, message: "Κάτι πήγε στραβά. Δοκιμάστε ξανά." };
  }
}
