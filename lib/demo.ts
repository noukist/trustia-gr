// =============================================================
// lib/demo.ts
// =============================================================
// Demo professionals (made-up profiles for testing) all have an id
// that starts with "d0000000-". They show up on the site like any
// other profile, but must stay out of search engines: their names
// and reviews are not real.
// =============================================================

const DEMO_ID_PREFIX = "d0000000-";

export function isDemoProfessional(id: string): boolean {
  return id.startsWith(DEMO_ID_PREFIX);
}

/** PostgREST `.or()` filter that keeps only the real professionals */
export const NOT_DEMO_FILTER =
  "id.lt.d0000000-0000-0000-0000-000000000000,id.gte.d0000001-0000-0000-0000-000000000000";

/**
 * The whole site is a demo for now: bookings are not real appointments.
 * true shows the notice in the booking forms and lets a customer play
 * the answer of a made-up professional in "My bookings". Set to false
 * when real professionals answer. Payments have their own switch in
 * lib/payments.ts. The emails have a copy of this switch, because they
 * are sent from supabase/functions/send-notification-emails.
 */
export const SITE_IS_DEMO = true;
