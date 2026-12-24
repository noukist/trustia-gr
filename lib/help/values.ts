// =============================================================
// lib/help/values.ts
// =============================================================
// Fills in the numbers of the help articles, {free}, {answer}…, from the
// admin settings (table platform_settings), so that an article does not
// go on saying the old number. Cached for five minutes, without the
// visitor's cookies, like lib/categories-server.ts.
// =============================================================

import { cache } from "react";

/** Token of the articles → setting, and the number if the database does not answer */
const VALUES = {
  free:   { key: "free_trial_months",       fallback: 6 },
  early:  { key: "early_free_trial_months", fallback: 12 },
  places: { key: "early_free_trial_limit",  fallback: 150 },
  answer: { key: "response_deadline_hours", fallback: 24 },
  grace:  { key: "grace_period_days",       fallback: 7 },
} as const;

export const TOKENS = Object.keys(VALUES);

/** Returns a function that fills in the numbers of one text */
export const getFill = cache(async (): Promise<(text: string) => string> => {
  const numbers: Record<string, number> = Object.fromEntries(Object.entries(VALUES).map(([token, v]) => [token, v.fallback]));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    const wanted = Object.values(VALUES).map((v) => v.key).join(",");
    const res = await fetch(`${url}/rest/v1/platform_settings?select=key,value&key=in.(${wanted})`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
      next:    { revalidate: 300 },
    });
    const rows = res.ok ? ((await res.json()) as { key: string; value: unknown }[]) : [];
    for (const [token, v] of Object.entries(VALUES)) {
      const n = Number(rows.find((r) => r.key === v.key)?.value);
      if (n > 0) numbers[token] = n;
    }
  } catch { /* the numbers above are the ones the site started with */ }
  return (text) => text.replace(/\{(\w+)\}/g, (whole, token) => String(numbers[token] ?? whole));
});
