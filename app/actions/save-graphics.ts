// =============================================================
// app/actions/save-graphics.ts
// =============================================================
// Server Action: stores the graphics settings (staff with "appearance.edit").
//
// TABLE: platform_settings, key "graphics"
//   value = { "season": "auto|none|christmas|easter", "category3d": true }
//   Rules of migration 028 decide who may write it.
// =============================================================

"use server";

import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseGraphics, type GraphicsSettings } from "@/lib/graphics";
import { GRAPHICS_CACHE_TAG, GRAPHICS_SETTING_KEY } from "@/lib/graphics-server";

export async function saveGraphics(input: GraphicsSettings): Promise<{ ok: boolean; message?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Συνδέσου ξανά και δοκίμασε πάλι." };

  // .select() returns the written row, so a write the policy ignored is not reported as saved
  const { data, error } = await supabase
    .from("platform_settings")
    .upsert({
      key:         GRAPHICS_SETTING_KEY,
      value:       parseGraphics(input), // only known values are stored
      description: "Εποχή του σπιτιού και 3D στις κατηγορίες (καρτέλα Εμφάνιση)",
      updated_by:  user.id,
      updated_at:  new Date().toISOString(),
    })
    .select("key");

  if (error || !data?.length) {
    console.error("[saveGraphics] DB error:", error?.message ?? "no row written");
    return { ok: false, message: "Δεν αποθηκεύτηκε. Δεν έχεις δικαίωμα για αυτό." };
  }

  updateTag(GRAPHICS_CACHE_TAG); // the next page view already follows the new settings
  return { ok: true };
}
