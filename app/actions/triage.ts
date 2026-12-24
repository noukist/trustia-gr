// =============================================================
// app/actions/triage.ts
// =============================================================
// Server Actions of the request triage (lib/ai/triage/).
//   findService      the home page: only while the switch is on
//   tryTriage        the admin panel: also while it is off, and shows every step
//   saveTriageSwitch the switch itself
//
// Neither the text nor the answer is stored or written to the log.
// Every function here can be called by anybody with a crafted request,
// so each one checks its own rights.
// =============================================================

"use server";

import { updateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getStaffAccess } from "@/lib/access/server";
import { can } from "@/lib/access/permissions";
import { getCategories } from "@/lib/categories-server";
import { TRIAGE_CACHE_TAG, TRIAGE_SETTING_KEY, isEnabled } from "@/lib/ai/settings";
import { connectedModel } from "@/lib/ai/triage/model";
import { triage } from "@/lib/ai/triage/triage";
import type { TriageAnswer, TriageResult } from "@/lib/ai/triage/types";

async function run(supabase: SupabaseClient, text: unknown): Promise<TriageResult> {
  return triage(text, {
    categories: await getCategories(),
    model:      connectedModel(),
    takeCall:   async () => {
      // Paid calls are for signed-in people: a limit per person needs a person
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return "χωρίς σύνδεση";
      const { data, error } = await supabase.rpc("take_ai_call", { p_feature: "triage" });
      if (error) return "ο μετρητής δεν απάντησε";
      return data?.ok === true ? "ok" : String(data?.reason ?? "refused");
    },
  });
}

const isStaff = async (supabase: SupabaseClient) => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const access = await getStaffAccess(supabase);
  return !!access && can(access, "settings.edit");
};

/** null: the feature is switched off */
export async function findService(text: string): Promise<TriageAnswer | null> {
  const supabase = await createClient();
  // Asked fresh every time, so switching off counts at once, also for pages that are already open
  const { data } = await supabase.from("platform_settings").select("value").eq("key", TRIAGE_SETTING_KEY).maybeSingle();
  return isEnabled(data?.value) ? (await run(supabase, text)).answer : null;
}

/** null: no right to use it */
export async function tryTriage(text: string): Promise<TriageResult | null> {
  const supabase = await createClient();
  return (await isStaff(supabase)) ? run(supabase, text) : null;
}

export async function saveTriageSwitch(enabled: boolean): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false };

  // The rules of the table decide who may write; .select() shows whether a row was really written
  const { data, error } = await supabase
    .from("platform_settings")
    .upsert({
      key:         TRIAGE_SETTING_KEY,
      value:       { enabled: enabled === true },
      description: "Αναζήτηση με δικά σου λόγια στην αρχική (διακόπτης στην καρτέλα Ρυθμίσεις)",
      updated_by:  user.id,
      updated_at:  new Date().toISOString(),
    })
    .select("key");
  if (error || !data?.length) {
    console.error("[saveTriageSwitch]", error?.message ?? "no row written");
    return { ok: false };
  }
  updateTag(TRIAGE_CACHE_TAG);
  return { ok: true };
}
