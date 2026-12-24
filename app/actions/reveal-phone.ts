// =============================================================
// app/actions/reveal-phone.ts
// =============================================================
// Server Action: returns a professional's phone number, only to
// a logged-in user who pressed "Εμφάνιση τηλεφώνου".
//
// WHY an action and not a prop?
//   Anything passed as a prop to a Client Component is written into
//   the page's HTML, so the number was readable in the source even
//   while the button still hid it. Now it leaves the server only
//   after the session has been checked here.
//
// The column itself cannot be read by anyone (migration 033). The
// database function reveal_phone() gives one number at a time and stops
// an account that opens more than 50 different ones in a day.
//
// Somebody who has just signed up and not pressed the link in the email
// yet has no session. For that person the id of the new account waits in
// a cookie (app/actions/pending-account.ts) and the database function
// reveal_phone_before_confirming() gives up to three numbers in the first
// day (migration 165). The answer then carries `confirmFirst: true`, so
// the page can say what the confirmation is still needed for.
// =============================================================

"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { PENDING_COOKIE, isAccountId } from "@/lib/auth/pending-account";

type RevealPhoneResult =
  | { ok: true;  phone: string; confirmFirst?: boolean }
  // "confirm": signed up, used the numbers of an unconfirmed account; the email link comes first now
  | { ok: false; reason: "login" | "limit" | "confirm" | "error" };

export async function revealPhone(professionalId: string): Promise<RevealPhoneResult> {
  // Server Actions are public endpoints: never trust the argument's type
  if (typeof professionalId !== "string" || !professionalId) {
    return { ok: false, reason: "error" };
  }

  const supabase = await createClient();

  // getUser() validates the session with Supabase; getSession() would only read the cookie
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // Not signed in. Signed up a moment ago and not confirmed yet?
    const pending = (await cookies()).get(PENDING_COOKIE)?.value;
    if (!isAccountId(pending)) return { ok: false, reason: "login" };

    const { data: early, error: earlyError } = await supabase
      .rpc("reveal_phone_before_confirming", { p_account: pending, p_professional_id: professionalId });
    const answer = early as { phone?: string; limited?: boolean; confirm?: boolean } | null;

    if (answer?.phone)   return { ok: true, phone: answer.phone, confirmFirst: true };
    if (answer?.limited) return { ok: false, reason: "confirm" };
    // Confirmed meanwhile, older than a day, or an id that was never an account: the usual way in.
    // Also when the function is not there yet (the code can go live before migration 165).
    if (earlyError) console.error("[revealPhone] before confirming:", earlyError.message);
    return { ok: false, reason: "login" };
  }

  // Same visibility rules as the public profile page (migration 032)
  const { data: answer, error } = await supabase
    .rpc("reveal_phone", { p_professional_id: professionalId });
  const data = answer as { phone?: string; limited?: boolean } | null;

  if (data?.limited) return { ok: false, reason: "limit" };
  if (error || !data?.phone) {
    if (error) console.error("[revealPhone] DB error:", error.message);
    return { ok: false, reason: "error" };
  }

  return { ok: true, phone: data.phone };
}
