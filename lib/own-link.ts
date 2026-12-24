// =============================================================
// lib/own-link.ts
// =============================================================
// The professional's own link and QR end in this. When somebody with an
// account opens the profile from there, came_by_link() counts them for the
// professional's place in the lists (migration 152). Nothing is stored in
// the browser: who is signed out keeps it in the address through sign-in.
// =============================================================

export const FROM_OWN_LINK = "from=me";

/** The address of this page for /login?next=, with this mark and with what they were
 *  searching for (?trade=, lib/trades.ts). Only in the browser */
export const hereForLogin = (pathname: string): string =>
  pathname + (typeof window === "undefined" ? "" : window.location.search);
