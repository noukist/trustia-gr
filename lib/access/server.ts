// =============================================================
// lib/access/server.ts
// =============================================================
// Reads the rights of the signed-in person. Asked on every request and
// never cached: when someone leaves a group, it counts at once.
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import { NO_ACCESS, type StaffAccess } from "@/lib/access/permissions";

/** null when the person is not on the staff */
export async function getStaffAccess(supabase: SupabaseClient): Promise<StaffAccess | null> {
  // Someone who was added by email gets the rights the first time they come here
  const accepted = await supabase.rpc("accept_staff_invitations");
  if (accepted.error) console.error("[access] invitations:", accepted.error.message);

  const { data, error } = await supabase.rpc("my_staff_access");
  if (error) {
    console.error("[access] rights not read:", error.message);
    return null;
  }
  const access = { ...NO_ACCESS, ...(data as Partial<StaffAccess>) };
  return access.global || access.groups.length > 0 ? access : null;
}
