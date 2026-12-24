// =============================================================
// app/actions/stop-alerts.ts
// =============================================================
// The button of /stop/<token>: no more "notify me" emails to the
// address that the token belongs to (stop_alerts() in migration 071).
// =============================================================

"use server";

import { createClient } from "@/lib/supabase/server";

export async function stopAlerts(token: string): Promise<{ ok: boolean }> {
  // Something that cannot be a token gets the same answer as an unknown one
  if (typeof token !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return { ok: true };
  const supabase = await createClient();
  const { error } = await supabase.rpc("stop_alerts", { p_token: token });
  if (error) console.error("[stopAlerts]", error.message);
  return { ok: !error };
}
