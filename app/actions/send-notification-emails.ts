// =============================================================
// app/actions/send-notification-emails.ts
// =============================================================
// Server Action for the booking forms, which save the booking from
// the browser: sends the waiting notification emails afterwards.
//
// It takes no input. What is sent, and to whom, comes only from the
// notifications that the database wrote.
// =============================================================

"use server";

import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";

export async function sendWaitingEmails(): Promise<void> {
  const supabase = await createClient();
  after(() => sendNotificationEmails(supabase)); // the person does not wait for it
}
