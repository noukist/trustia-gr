// =============================================================
// app/actions/account.ts
// =============================================================
// What a person changes about their own account without writing to us.
// The database decides what is allowed: change_my_category() and
// delete_my_account(), migration 046, and set_my_trades(), migration 160.
// =============================================================

"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";
import type { TradesPriceProps } from "@/components/professional/TradesPrice";

export type AccountError = "signed_out" | "staff" | "stopped" | "other_price" | "has_history" | "too_many" | "failed";
export type AccountResult = { ok: true } | { ok: false; error: AccountError };

const KNOWN: AccountError[] = ["signed_out", "staff", "stopped", "other_price", "has_history", "too_many"];

function failure(where: string, message: string): AccountResult {
  const known = KNOWN.find((code) => message === code);
  if (!known) console.error(`[account] ${where}:`, message);
  return { ok: false, error: known ?? "failed" };
}

export async function changeCategory(categoryId: string): Promise<AccountResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };
  const { error } = await supabase.rpc("change_my_category", { p_category_id: categoryId });
  if (error) return failure("change_my_category", error.message);
  revalidatePath("/[locale]/dashboard", "page");
  return { ok: true };
}

/** What they do besides the main trade: the whole list each time */
export async function saveTrades(extra: string[]): Promise<AccountResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };
  const { error } = await supabase.rpc("set_my_trades", { p_extra: extra });
  if (error) return failure("set_my_trades", error.message);
  revalidatePath("/[locale]/dashboard", "page");
  return { ok: true };
}

/** What the subscription would cost with these other trades. Changes nothing (migration 163) */
export async function priceWithTrades(extra: string[]): Promise<TradesPriceProps | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_price_with", { p_extra: extra })
    .maybeSingle<{ now_total: number; new_total: number; months: number; paid_until: string | null }>();
  if (error) console.error("[account] my_price_with:", error.message);
  return data && { before: Number(data.now_total), after: Number(data.new_total), months: data.months, paidUntil: data.paid_until };
}

/** Cannot be undone. The page asks first (components/profile/DeleteAccount.tsx) */
export async function deleteAccount(): Promise<AccountResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };

  // First the database, all or nothing: if it refuses, no photo is lost
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return failure("delete_my_account", error.message);

  // The session is gone, but its token still opens the person's own folders for a while
  await Promise.all([removePhotos(supabase, user.id), sendNotificationEmails(supabase)]);
  await supabase.auth.signOut({ scope: "local" }).catch(() => {}); // clears the cookies
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Every file in the person's own folders. Never throws: the account is already deleted */
async function removePhotos(supabase: SupabaseClient, userId: string) {
  await Promise.all(["avatars", "portfolio", "business", "reviews"].map(async (name) => {
    try {
      const bucket = supabase.storage.from(name);
      // At most 1,000 at a time; what was removed is no longer listed
      for (let round = 0; round < 10; round++) {
        const { data, error } = await bucket.list(userId, { limit: 1000 });
        if (error) throw error;
        if (!data.length) return;
        const { data: removed, error: failed } = await bucket.remove(data.map((file) => `${userId}/${file.name}`));
        if (failed) throw failed;
        if (!removed.length) throw new Error("nothing was removed");
      }
    } catch (err) {
      console.error(`[account] photos of a deleted account stayed in ${name}/${userId}:`, err instanceof Error ? err.message : err);
    }
  }));
}
