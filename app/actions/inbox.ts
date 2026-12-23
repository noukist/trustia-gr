// =============================================================
// app/actions/inbox.ts
// =============================================================
// Server Actions of the shared inbox (admin tab "Εισερχόμενα"). Each one
// calls a function of migration 029, which checks the caller's rights
// and that no colleague has the message.
// =============================================================

"use server";

import { revalidatePath } from "next/cache";
import type { StaffResult } from "@/app/actions/staff";
import { createClient } from "@/lib/supabase/server";

const REASONS: Record<string, string> = {
  not_allowed: "Δεν έχεις δικαίωμα για αυτό.",
  not_found:   "Το μήνυμα δεν βρέθηκε. Άνοιξε ξανά τη σελίδα.",
  taken:       "Το έχει αναλάβει άλλος. Η σελίδα ενημερώθηκε.",
  bad_text:    "Γράψε κάτι, έως 5.000 γράμματα.",
};

async function call(name: string, args: Record<string, unknown>): Promise<StaffResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(name, args);
  // Also after "taken": the page must show who has it now
  if (!error || error.message === "taken") revalidatePath("/[locale]/admin", "page");
  if (!error) return { ok: true };
  const message = REASONS[error.message];
  if (!message) console.error(`[inbox] ${name}:`, error.message);
  return { ok: false, message: message ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." };
}

/** takeOver: also when a colleague has it */
export async function claimMessage(id: string, takeOver = false): Promise<StaffResult> {
  return call("inbox_claim", { p_id: id, p_take_over: takeOver });
}

export async function releaseMessage(id: string): Promise<StaffResult> {
  return call("inbox_release", { p_id: id });
}

export async function setMessageClosed(id: string, closed: boolean): Promise<StaffResult> {
  return call("inbox_set_closed", { p_id: id, p_closed: closed });
}

/** note: only the staff sees it. out: the answer to the customer. */
export async function writeEntry(id: string, kind: "note" | "out", body: string): Promise<StaffResult> {
  return call("inbox_write", { p_id: id, p_kind: kind, p_body: body });
}
