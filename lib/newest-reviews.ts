// =============================================================
// lib/newest-reviews.ts
// =============================================================
// The words shown under each name in a list of professionals
// (app/[locale]/services and app/[locale]/[category]/[area]).
// =============================================================

import { createClient } from "@/lib/supabase/server";

/** The newest written review of each, good or bad: choosing the good ones would be advertising */
export async function newestWords(ids: string[]): Promise<Map<string, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("professionals")
    .select("id, reviews(text)")
    .in("id", ids)
    .eq("reviews.status", "active")
    .is("reviews.deleted_at", null)
    .not("reviews.text", "is", null)
    .order("created_at", { referencedTable: "reviews", ascending: false })
    .limit(1, { referencedTable: "reviews" });
  // The list is worth showing without them
  if (error) console.error("[newest-reviews] reviews:", error.message);
  return new Map((data ?? []).flatMap((p) => {
    const text = p.reviews[0]?.text?.trim();
    return text ? [[p.id as string, text] as const] : [];
  }));
}
