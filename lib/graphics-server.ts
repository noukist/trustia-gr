// =============================================================
// lib/graphics-server.ts
// =============================================================
// Reads the saved graphics settings (season, 3D on categories).
// Same idea as lib/theme-server.ts: a cached request without the
// visitor's cookies, cleared when an admin saves.
// =============================================================

import { DEFAULT_GRAPHICS, parseGraphics, type GraphicsSettings } from "@/lib/graphics";

/** Key of the row in platform_settings */
export const GRAPHICS_SETTING_KEY = "graphics";
/** Cache tag cleared by the saveGraphics action */
export const GRAPHICS_CACHE_TAG = "graphics";

export async function getGraphics(): Promise<GraphicsSettings> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return DEFAULT_GRAPHICS;

  try {
    const res = await fetch(
      `${url}/rest/v1/platform_settings?key=eq.${GRAPHICS_SETTING_KEY}&select=value`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        next:    { revalidate: 300, tags: [GRAPHICS_CACHE_TAG] },
      },
    );
    if (!res.ok) return DEFAULT_GRAPHICS;
    const rows: unknown = await res.json();
    return parseGraphics(Array.isArray(rows) ? rows[0]?.value : null);
  } catch {
    return DEFAULT_GRAPHICS; // graphics must never take the site down
  }
}
