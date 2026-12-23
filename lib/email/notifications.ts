// =============================================================
// lib/email/notifications.ts
// =============================================================
// Asks Supabase to send the waiting notifications as emails too.
// The work is in supabase/functions/send-notification-emails.
//
// Call it after an action that notifies somebody, with the client of
// the signed-in person (server or browser).
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";

/** Never throws: an email problem must not break the booking itself */
export async function sendNotificationEmails(supabase: SupabaseClient): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke("send-notification-emails", { method: "POST" });
    if (error) console.error("[email] not sent:", error.message);
  } catch (err) {
    console.error("[email] not sent:", err instanceof Error ? err.message : err);
  }
}
