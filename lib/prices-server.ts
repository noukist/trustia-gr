// =============================================================
// lib/prices-server.ts
// =============================================================
// Reads the subscription prices from the database. Same idea as
// lib/categories-server.ts: a cached request without the visitor's
// cookies, cleared when somebody saves in the tab "Τιμές"
// (app/actions/save-prices.ts).
// =============================================================

import { cache } from "react";
import { BUILT_IN_PLANS, PRICE_COLUMNS, toPlans, type PlanOption } from "@/lib/pricing";

/** Cache tag cleared by the savePrices action */
export const PRICES_CACHE_TAG = "prices";

export const getPlans = cache(async (): Promise<PlanOption[]> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return BUILT_IN_PLANS;

  try {
    const res = await fetch(`${url}/rest/v1/subscription_prices?select=${PRICE_COLUMNS}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next:    { revalidate: 300, tags: [PRICES_CACHE_TAG] },
    });
    return res.ok ? toPlans(await res.json()) : BUILT_IN_PLANS;
  } catch {
    // Better than a page without prices. The database refuses a
    // registration if its own price is another one.
    return BUILT_IN_PLANS;
  }
});
