// =============================================================
// lib/auth/pending-account.ts
// =============================================================
// The name and the shape of the cookie that remembers an account whose
// email is not confirmed yet (see app/actions/pending-account.ts and
// migration 165). Kept apart so that server and tests read the same.
// =============================================================

export const PENDING_COOKIE = "trustia_pending";

/** The confirmation link is expected within a day; the database also refuses older accounts */
export const PENDING_SECONDS = 24 * 60 * 60;

/** The id Supabase gives a new account: a UUID and nothing else */
export function isAccountId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Only a profile page gets the number opened on arrival; `next` is already a safe path of this site */
export function profileWithPhoneOpen(next: string | null): string | null {
  if (!next || !/^\/(en\/)?professional\/[^/?#]+$/.test(next)) return null;
  return `${next}?phone=open`;
}
