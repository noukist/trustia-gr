// =============================================================
// lib/auth/next-path.ts
// =============================================================
// Where to go after signing in, e.g. back to the admin panel.
//
// Pages send people to /login?next=/path. Email sign-in reads it from
// the address. Google and Facebook leave the site and come back to
// /auth/callback, so for them the path waits in a short-lived cookie:
// adding it to the callback address would not match the addresses that
// Supabase allows.
// =============================================================

export const NEXT_COOKIE = "trustia_next";

/** Only a path of this site: "//other.site" or "https://…" would send people elsewhere */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !/^\/(?![/\\])/.test(value) || /[\u0000-\u001f\\]/.test(value)) return null;
  return value;
}

/** Browser only: remembers where to come back to from Google or Facebook: `here`, or else ?next= of the current page */
export function rememberNextPath(here?: string): void {
  const next = safeNextPath(here ?? new URLSearchParams(window.location.search).get("next"));
  document.cookie = `${NEXT_COOKIE}=${next ? encodeURIComponent(next) : ""}; path=/; max-age=${next ? 600 : 0}; samesite=lax`;
}
