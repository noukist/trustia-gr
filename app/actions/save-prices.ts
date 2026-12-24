// =============================================================
// app/actions/save-prices.ts
// =============================================================
// Server Action: changes the three prices of one price group (admin tab
// "Τιμές"). The database function staff_set_prices (migration 042) checks
// the right "prices.edit", keeps the old prices and writes the history.
// =============================================================

"use server";

import { updateTag } from "next/cache";
import type { StaffResult } from "@/app/actions/staff";
import type { PlanOption, TierId } from "@/lib/pricing";
import { PRICES_CACHE_TAG } from "@/lib/prices-server";
import { createClient } from "@/lib/supabase/server";

/** Euros for the whole period, by plan */
export type Totals = Record<PlanOption["id"], number>;

const REASONS: Record<string, string> = {
  not_allowed:       "Δεν έχεις δικαίωμα να αλλάξεις αυτές τις τιμές.",
  changed_meanwhile: "Κάποιος άλλος άλλαξε αυτές τις τιμές μόλις τώρα. Άνοιξε ξανά τη σελίδα για να τις δεις.",
  bad_price:         "Γράψε ποσά από 1 € έως 2.000 €, με έως δύο δεκαδικά.",
  longer_costs_more: "Το μεγαλύτερο πλάνο δεν μπορεί να κοστίζει περισσότερο τον μήνα από το μικρότερο.",
};

/** seen: the prices that were on the screen */
export async function savePrices(tier: TierId, totals: Totals, seen: Totals): Promise<StaffResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_set_prices", { p_tier: tier, p_totals: totals, p_seen: seen });
  if (error) {
    if (!REASONS[error.message]) console.error("[prices]", error.message);
    return { ok: false, message: REASONS[error.message] ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." };
  }
  updateTag(PRICES_CACHE_TAG); // the next page view already has them
  return { ok: true };
}
