// =============================================================
// app/api/health/route.ts: do the site and its database answer?
// =============================================================
// For the alarm that looks at the site every five minutes.
//   200 {"site":"ok","database":"ok"}
//   503 {"site":"ok","database":"no answer"}
//
// Open to everyone, so it says nothing more: no version, no address, no
// reason. The reason is written only in the logs of the server.
// It asks for one category, which every visitor may read anyway.
// =============================================================

import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/** An answer slower than this counts as none */
const PATIENCE_MS = 5000;
/** Many calls together ask the database once */
const KEEP_MS = 10_000;

let last: { at: number; answer: Promise<boolean> } | null = null;

async function databaseAnswers(): Promise<boolean> {
  try {
    // Not lib/supabase/public.ts: that one keeps its answers for five minutes
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth:   { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
    const { data, error } = await supabase.from("categories").select("id").limit(1).abortSignal(AbortSignal.timeout(PATIENCE_MS));
    if (error) console.error("[health]", error.message);
    return !error && data.length === 1;
  } catch (e) {
    console.error("[health]", e);
    return false;
  }
}

export async function GET() {
  if (!last || Date.now() - last.at > KEEP_MS) last = { at: Date.now(), answer: databaseAnswers() };
  const ok = await last.answer;
  return Response.json(
    { site: "ok", database: ok ? "ok" : "no answer" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
