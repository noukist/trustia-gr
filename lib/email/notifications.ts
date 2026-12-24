// =============================================================
// lib/email/notifications.ts
// =============================================================
// Asks Supabase to send the waiting notifications to phones and as emails.
// The work is in supabase/functions/send-notification-emails.
//
// SERVER ONLY. Call it inside after(), after an action that notifies
// somebody. From the browser use app/actions/send-notification-emails.ts.
//
// WHERE THE KEY COMES FROM
//   Resend's own integration keeps RESEND_API_KEY on Vercel, so nobody
//   copies it by hand. We pass it on with each call, together with the
//   token that Vercel gives to every request: with it the function can
//   check that the key really comes from the live Trustia project.
//   Previews and local copies send nothing.
// =============================================================

import "server-only";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Never throws: an email problem must not break the booking itself */
export async function sendNotificationEmails(supabase: SupabaseClient): Promise<void> {
  try {
    const key   = process.env.RESEND_API_KEY;
    const proof = (await headers()).get("x-vercel-oidc-token");
    if (process.env.VERCEL_ENV !== "production" || !key) return;
    if (!proof) {
      console.error("[email] not sent: Vercel gave no OIDC token (project settings, Security)");
      return;
    }

    const { error } = await supabase.functions.invoke("send-notification-emails", {
      method:  "POST",
      headers: { "x-resend-key": key, "x-vercel-proof": proof },
    });
    if (error) console.error("[email] not sent:", error.message);
  } catch (err) {
    console.error("[email] not sent:", err instanceof Error ? err.message : err);
  }
}
