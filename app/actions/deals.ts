// =============================================================
// app/actions/deals.ts
// =============================================================
// Server Actions for personal deals and late renewals (admin tab
// "Συμφωνίες") and for the member who asks to keep their price. The
// functions of migration 125 check the rights and write the history.
// =============================================================

"use server";

import { revalidatePath } from "next/cache";
import type { StaffResult } from "@/app/actions/staff";
import { createClient } from "@/lib/supabase/server";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";

const REASONS: Record<string, string> = {
  not_allowed:         "Δεν έχεις δικαίωμα για αυτό.",
  own_profile:         "Είναι το δικό σου προφίλ. Πρέπει να το κάνει κάποιος άλλος.",
  not_found:           "Δεν βρέθηκε. Άνοιξε ξανά τη σελίδα.",
  changed_meanwhile:   "Κάτι άλλαξε μόλις τώρα. Άνοιξε ξανά τη σελίδα για να το δεις.",
  bad_reason:          "Γράψε με λίγα λόγια το γιατί, έως 300 γράμματα.",
  bad_deal:            "Γράψε έκπτωση από 1 έως 99 και διάρκεια έως 120 μήνες.",
  too_late_for_helper: "Η καθυστέρηση είναι μεγάλη. Το αποφασίζει κάποιος με δικαίωμα να δίνει συμφωνίες.",
};

async function call(name: string, args: Record<string, unknown>): Promise<StaffResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(name, args);
  if (error) {
    if (!REASONS[error.message]) console.error(`[deals] ${name}:`, error.message);
    return { ok: false, message: REASONS[error.message] ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." };
  }
  revalidatePath("/[locale]/admin", "page");
  await sendWaitingEmails();
  return { ok: true };
}

/** percent null: free. months null: no end. seen: the deal on the screen, or null */
export async function giveDeal(id: string, percent: number | null, months: number | null, reason: string, seen: string | null): Promise<StaffResult> {
  return call("staff_give_deal", { p_professional_id: id, p_percent: percent, p_months: months, p_reason: reason, p_seen: seen });
}

export async function stopDeal(id: string, reason: string, seen: string): Promise<StaffResult> {
  return call("staff_stop_deal", { p_professional_id: id, p_reason: reason, p_seen: seen });
}

/** keep: "this person did not miss it" */
export async function decideLate(id: string, keep: boolean, reason: string): Promise<StaffResult> {
  return call("staff_decide_late", { p_professional_id: id, p_keep: keep, p_reason: reason });
}

/** The member's own press. True when it was sent. */
export async function askToKeepPrice(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("ask_to_keep_price");
  if (error) {
    // Pressed twice, or answered in the meantime: the page shows how it stands
    if (error.message !== "nothing_to_ask") { console.error("[deals] ask:", error.message); return false; }
  } else {
    await sendWaitingEmails();
  }
  revalidatePath("/[locale]/dashboard", "page");
  return true;
}
