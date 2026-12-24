// =============================================================
// lib/auth/why-failed.ts
// =============================================================
// Supabase answers in English and for programmers ("Failed to fetch").
// Whatever we do not name ourselves becomes one of three sentences that
// tell the person what to do.
// =============================================================
import type { AuthError } from "@supabase/supabase-js";

/** The key of a text in messages/*.json, under auth.errors */
export function whyFailed(error: Pick<AuthError, "message" | "status" | "code">): "noConnection" | "tooMany" | "tryAgain" {
  if (!error.status || /failed to fetch|network|load failed/i.test(error.message)) return "noConnection";
  if (error.status === 429 || /rate limit/i.test(error.message)) return "tooMany";
  return "tryAgain";
}
