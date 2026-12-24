// =============================================================
// lib/ai/settings.ts
// =============================================================
// The off switch of the AI features: a row of platform_settings.
//   key "ai_triage", value {"enabled": true}
// No row, a row that cannot be read or any other value means OFF.
// The database checks the same row before it allows a paid call
// (take_ai_call in migration 045).
// =============================================================

export const TRIAGE_SETTING_KEY = "ai_triage";
/** Cache tag cleared by the switch in the admin panel */
export const TRIAGE_CACHE_TAG = "ai_triage";

export function isEnabled(value: unknown): boolean {
  return typeof value === "object" && value !== null && (value as { enabled?: unknown }).enabled === true;
}

/** For showing the field on the page. Cached like lib/graphics-server.ts; the action asks again, without a cache. */
export async function isTriageShown(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/rest/v1/platform_settings?key=eq.${TRIAGE_SETTING_KEY}&select=value`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next:    { revalidate: 300, tags: [TRIAGE_CACHE_TAG] },
    });
    if (!res.ok) return false;
    const rows: unknown = await res.json();
    return Array.isArray(rows) && isEnabled(rows[0]?.value);
  } catch {
    return false;
  }
}
