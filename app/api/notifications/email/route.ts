// =============================================================
// app/api/notifications/email/route.ts
// =============================================================
// POST — sends the waiting notification emails. The booking forms run
// in the browser and call this after a booking, so that the
// professional hears of it. Takes no input: who gets what is decided
// by the notifications the database wrote.
//
// Server actions call sendNotificationEmails() directly instead.
// =============================================================

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";

export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { missing } = await sendNotificationEmails();
  // Counts would tell a user about other people's emails, so only this
  return NextResponse.json({ ready: !missing, missing });
}
