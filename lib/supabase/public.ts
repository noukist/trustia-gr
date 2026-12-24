// =============================================================
// lib/supabase/public.ts
// =============================================================
// Supabase client for data that is the same for every visitor.
// It carries no cookies and its answers are kept for five minutes,
// so a busy page does not read the same thousand rows every time.
// For anything that depends on who is signed in, use server.ts.
// =============================================================

import { createClient as createSupabase } from "@supabase/supabase-js";

export function createPublicClient() {
  return createSupabase(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth:   { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 300 } }) },
    },
  );
}
