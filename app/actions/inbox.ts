// =============================================================
// app/actions/inbox.ts
// =============================================================
// Server Actions of the shared inbox (admin tab "Εισερχόμενα"). Each one
// calls a function of migrations 029 and 040, which checks the caller's
// rights and that no colleague has the message. An answer is saved first
// and then sent by the Edge Function "inbox-email": whatever happens to
// the sending, the text is not lost.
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

/** Only the staff sees it */
export async function writeNote(id: string, body: string): Promise<StaffResult> {
  return call("inbox_write", { p_id: id, p_kind: "note", p_body: body });
}

const NOT_SENT: Record<string, string> = {
  daily_limit: "Τελείωσαν τα email της ημέρας. Πάτα «Στείλε ξανά» αύριο.",
  not_ready:   "Το email του Trustia δεν έχει συνδεθεί ακόμα.",
  not_waiting: "Στέλνεται ήδη ή έχει σταλεί. Η σελίδα ενημερώθηκε.",
  not_allowed: "Δεν έχεις δικαίωμα για αυτό.",
};

/** Also for a second attempt: the database gives each answer out only once */
export async function sendAnswer(entry: string): Promise<StaffResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("inbox-email", { body: { entry }, signal: AbortSignal.timeout(20_000) });
  if (error) console.error("[inbox] not sent:", error.message);
  revalidatePath("/[locale]/admin", "page");
  return data?.result === "sent" ? { ok: true } : { ok: false, message: NOT_SENT[data?.result] ?? "Δεν στάλθηκε. Δοκίμασε ξανά." };
}

/** saved: the text is kept, even if the email did not leave */
export async function answerCustomer(id: string, body: string): Promise<StaffResult & { saved: boolean }> {
  const supabase = await createClient();
  const { data: entry, error } = await supabase.rpc("inbox_write", { p_id: id, p_kind: "out", p_body: body });
  if (error) {
    if (error.message === "taken") revalidatePath("/[locale]/admin", "page");
    if (!REASONS[error.message]) console.error("[inbox] inbox_write:", error.message);
    return { ok: false, saved: false, message: REASONS[error.message] ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." };
  }
  return { ...await sendAnswer(entry as string), saved: true };
}
