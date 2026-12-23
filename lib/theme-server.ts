// =============================================================
// lib/theme-server.ts
// =============================================================
// Reads the saved palette for the root layout and the social image.
//
// platform_settings is readable by everyone (policy settings_read_all),
// so this is a plain cached request without the visitor's cookies: one
// database read serves all visitors until an admin saves new colours.
// =============================================================

import { parseThemeColors, type ThemeColors } from "@/lib/theme";

/** Key of the row in platform_settings */
export const THEME_SETTING_KEY = "theme";
/** Cache tag cleared by the saveTheme action */
export const THEME_CACHE_TAG = "theme";

/** The saved colours, or null when the site uses its own palette */
export async function getThemeColors(): Promise<ThemeColors | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  try {
    const res = await fetch(
      `${url}/rest/v1/platform_settings?key=eq.${THEME_SETTING_KEY}&select=value`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        next:    { revalidate: 300, tags: [THEME_CACHE_TAG] },
      },
    );
    if (!res.ok) return null;
    const rows: unknown = await res.json();
    return Array.isArray(rows) ? parseThemeColors(rows[0]?.value) : null;
  } catch {
    // Colours must never take the site down: fall back to globals.css
    return null;
  }
}
