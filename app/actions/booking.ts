// =============================================================
// app/actions/booking.ts
// =============================================================
// Everything that a button about a booking can do. All of them answer
// { ok } or { ok: false, error }, so that the button can always say
// whether it worked. The database decides what is allowed (booking_action
// and send_to_another in migration 031, try_booking_answer in 024).
// =============================================================

"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";
import { SITE_IS_DEMO } from "@/lib/demo";
import type { BookingAction } from "@/lib/bookings";

export type BookingError = "signed_out" | "not_yours" | "changed_meanwhile" | "too_early" | "too_late" | "failed";
export type BookingResult = { ok: true; id?: string } | { ok: false; error: BookingError };

const KNOWN: BookingError[] = ["not_yours", "changed_meanwhile", "too_early", "too_late"];

/** Calls one function of the database; on success refreshes the pages and sends the emails */
async function run(fn: string, args: Record<string, unknown>): Promise<BookingResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };

  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const known = KNOWN.find((code) => error.message === code)
      ?? (error.message === "slot_taken" ? "changed_meanwhile" : undefined);
    if (!known) console.error(`[booking] ${fn}:`, error.message);
    // Somebody else moved first: show the page as it is now
    if (known === "changed_meanwhile") refreshPages();
    return { ok: false, error: known ?? "failed" };
  }

  after(() => sendNotificationEmails(supabase)); // the other side also gets it by email
  refreshPages();
  return { ok: true, id: typeof data === "string" ? data : undefined };
}

function refreshPages() {
  revalidatePath("/[locale]/bookings/[id]", "page");
  revalidatePath("/[locale]/my-bookings", "page");
  revalidatePath("/[locale]/dashboard", "page");
}

export async function changeBooking(bookingId: string, action: BookingAction, reason: string | null = null) {
  return run("booking_action", { p_booking_id: bookingId, p_action: action, p_reason: reason });
}

/** The same request to another professional. `id` is the new booking */
export async function sendToAnother(bookingId: string, professionalId: string) {
  return run("send_to_another", { p_booking_id: bookingId, p_professional_id: professionalId });
}

/** Demo: the customer plays the answer of a made-up professional */
export async function playAnswer(bookingId: string, accept: boolean): Promise<BookingResult> {
  if (!SITE_IS_DEMO) return { ok: false, error: "failed" };
  return run("try_booking_answer", { p_booking_id: bookingId, p_accept: accept });
}
