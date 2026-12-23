// =============================================================
// app/actions/save-theme.ts
// =============================================================
// Server Action: stores the site's three colours (staff with "appearance.edit").
//
// TABLE: platform_settings, key "theme"
//   value = { "primary": "#…", "accent": "#…", "deep": "#…" }
//   Rules of migration 028: Global admins and staff with
//   "appearance.edit". The database refuses anyone else even if they call this directly.
// =============================================================

"use server";

import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseThemeColors, type ThemeColors } from "@/lib/theme";
import { THEME_CACHE_TAG, THEME_SETTING_KEY } from "@/lib/theme-server";

export async function saveTheme(input: ThemeColors): Promise<{ ok: boolean; message?: string }> {
  // Only "#RRGGBB" gets through: these values are printed into every page
  const colors = parseThemeColors(input);
  if (!colors) return { ok: false, message: "Κάποιο χρώμα δεν είναι σωστό." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Συνδέσου ξανά και δοκίμασε πάλι." };

  // .select() returns the written row, so a write the policy ignored is not reported as saved
  const { data, error } = await supabase
    .from("platform_settings")
    .upsert({
      key:         THEME_SETTING_KEY,
      value:       colors,
      description: "Τα τρία βασικά χρώματα του site (καρτέλα Εμφάνιση)",
      updated_by:  user.id,
      updated_at:  new Date().toISOString(),
    })
    .select("key");

  if (error || !data?.length) {
    console.error("[saveTheme] DB error:", error?.message ?? "no row written");
    return { ok: false, message: "Δεν αποθηκεύτηκε. Δεν έχεις δικαίωμα για αυτό." };
  }

  updateTag(THEME_CACHE_TAG); // the next page view already has the new colours
  return { ok: true };
}
