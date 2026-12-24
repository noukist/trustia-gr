// =============================================================
// lib/demo.ts
// =============================================================
// Demo professionals (made-up profiles for testing) show up on the site
// like any other profile, with the label of components/ui/DemoLabel.tsx.
// They must stay out of search engines: their names and reviews are not
// real. There are two groups:
//   1. about 1,000 with an id that starts with "d0000000-"
//   2. the eight below, from April 2026, before that rule existed
// =============================================================

const DEMO_ID_PREFIX = "d0000000-";

/** a1000000-0000-0000-0000-000000000001 to …008 */
const FIRST_DEMO_IDS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `a1000000-0000-0000-0000-00000000000${n}`);

export function isDemoProfessional(id: string): boolean {
  return id.startsWith(DEMO_ID_PREFIX) || FIRST_DEMO_IDS.includes(id);
}

/** PostgREST `.or()` filter that keeps only the real professionals: before, between and after the two groups */
export const NOT_DEMO_FILTER = [
  `id.lt.${FIRST_DEMO_IDS[0]}`,
  `and(id.gt.${FIRST_DEMO_IDS[7]},id.lt.d0000000-0000-0000-0000-000000000000)`,
  "id.gte.d0000001-0000-0000-0000-000000000000",
].join(",");

/**
 * The whole site is a demo for now: bookings are not real appointments.
 * true shows the notice in the booking forms and lets a customer play
 * the answer of a made-up professional in "My bookings". Set to false
 * when real professionals answer. Payments have their own switch in
 * lib/payments.ts. The emails have a copy of this switch, because they
 * are sent from supabase/functions/send-notification-emails.
 */
export const SITE_IS_DEMO = true;
