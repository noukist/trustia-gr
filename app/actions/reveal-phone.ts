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
// =============================================================

"use server";

import { createClient } from "@/lib/supabase/server";

type RevealPhoneResult =
  | { ok: true;  phone: string }
  | { ok: false; reason: "login" | "limit" | "error" };

export async function revealPhone(professionalId: string): Promise<RevealPhoneResult> {
  // Server Actions are public endpoints: never trust the argument's type
  if (typeof professionalId !== "string" || !professionalId) {
    return { ok: false, reason: "error" };
  }

  const supabase = await createClient();

  // getUser() validates the session with Supabase; getSession() would only read the cookie
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "login" };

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
