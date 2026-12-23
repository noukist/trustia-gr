// =============================================================
// app/api/notifications/send/route.ts
// =============================================================
// Where the database knocks when its clock wrote notifications and
// nobody is on the site to send them (run_booking_clock, migration 031).
//
// Open to anyone on purpose, because it can do only one thing: send the
// emails that the database has already decided on. It takes no input and
// says nothing about what was sent.
// =============================================================

import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";

const PAUSE_MS = 20_000; // calls close together would find nothing new
let lastRun = 0;

export async function POST() {
  if (Date.now() - lastRun >= PAUSE_MS) {
    lastRun = Date.now();
    await sendNotificationEmails(await createClient()); // never throws
  }
  return new Response(null, { status: 204 });
}
