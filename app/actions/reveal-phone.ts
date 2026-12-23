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
// =============================================================

"use server";

import { createClient } from "@/lib/supabase/server";

type RevealPhoneResult =
  | { ok: true;  phone: string }
  | { ok: false; reason: "login" | "error" };

export async function revealPhone(professionalId: string): Promise<RevealPhoneResult> {
  // Server Actions are public endpoints: never trust the argument's type
  if (typeof professionalId !== "string" || !professionalId) {
    return { ok: false, reason: "error" };
  }

  const supabase = await createClient();

  // getUser() validates the session with Supabase; getSession() would only read the cookie
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "login" };

  // Same visibility rules as the public profile page
  const { data, error } = await supabase
    .from("professionals")
    .select("phone")
    .eq("id", professionalId)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !data?.phone) {
    if (error) console.error("[revealPhone] DB error:", error.message);
    return { ok: false, reason: "error" };
  }

  return { ok: true, phone: data.phone };
}
