// =============================================================
// app/actions/pending-account.ts
// =============================================================
// Server Action: remembers, on this device, the account that somebody
// has just made and not confirmed yet.
//
// WHY
//   Until the link in the confirmation email is pressed there is no
//   session. A new customer who signed up to call a plumber was sent to
//   the mailbox first. With this cookie the profile page can show up to
//   three phone numbers in the meantime (reveal-phone.ts, migration 165).
//   Everything else still needs the confirmed, signed-in account.
//
// WHAT IT IS NOT
//   It is not a sign-in. The cookie holds only the id that Supabase
//   returned to this browser at sign-up. Nothing reads it except
//   revealPhone(), and the database decides there whether the id is a
//   fresh, unconfirmed account. A made-up id opens nothing.
//
// httpOnly: scripts on the page cannot read it or pass it on.
// =============================================================

"use server";

import { cookies } from "next/headers";
import { PENDING_COOKIE, PENDING_SECONDS, isAccountId } from "@/lib/auth/pending-account";

export async function rememberPendingAccount(accountId: string): Promise<{ ok: boolean }> {
  // Server Actions are public endpoints: never trust the argument's type
  if (!isAccountId(accountId)) return { ok: false };

  (await cookies()).set(PENDING_COOKIE, accountId, {
    httpOnly: true,
    sameSite: "lax",
    secure:   process.env.NODE_ENV === "production",
    path:     "/",
    maxAge:   PENDING_SECONDS,
  });
  return { ok: true };
}
