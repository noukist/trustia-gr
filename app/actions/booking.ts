// =============================================================
// app/actions/booking.ts
// =============================================================
// Everything that a button about a booking can do. All of them answer
// { ok } or { ok: false, error }, so that the button can always say
// whether it worked. The database decides what is allowed (booking_action
// and send_to_another in migration 031, try_booking_answer in 024,
// everything about another time and the reminders in 041).
// =============================================================

"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { sendNotificationEmails } from "@/lib/email/notifications";
import { copyBookingPhotos } from "@/lib/booking-photos";
import { SITE_IS_DEMO } from "@/lib/demo";
import type { BookingAction } from "@/lib/bookings";

export type BookingError = "signed_out" | "not_yours" | "changed_meanwhile" | "too_early" | "too_late" | "failed"
  | "slot_taken" | "same_time" | "past_time" | "too_far" | "outside_hours" | "too_many" | "bad_phone" | "not_for_you";
export type BookingResult = { ok: true; id?: string } | { ok: false; error: BookingError };

const KNOWN: BookingError[] = ["not_yours", "changed_meanwhile", "too_early", "too_late",
  "slot_taken", "same_time", "past_time", "too_far", "outside_hours", "too_many", "bad_phone", "not_for_you"];

/** Calls one function of the database; on success refreshes the pages and sends the emails */
async function run(fn: string, args: Record<string, unknown>): Promise<BookingResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };

  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const known = KNOWN.find((code) => error.message === code);
    if (!known) console.error(`[booking] ${fn}:`, error.message);
    // Somebody else moved first: show the page as it is now
    if (known === "changed_meanwhile" || known === "slot_taken") refreshPages();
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

/** The customer's number in an open booking. Empty removes it (migration 117) */
export async function setBookingPhone(bookingId: string, phone: string) {
  return run("set_booking_phone", { p_booking_id: bookingId, p_phone: phone });
}

/** The same request to another professional. `id` is the new booking */
export async function sendToAnother(bookingId: string, professionalId: string) {
  const sent = await run("send_to_another", { p_booking_id: bookingId, p_professional_id: professionalId });
  // The request stands even if a photo does not make it
  if (sent.ok && sent.id) await copyBookingPhotos(await createClient(), bookingId, sent.id).catch(() => {});
  return sent;
}

/** "Can you do another time?" from either side. Without an hour: only the day */
export async function proposeTime(bookingId: string, date: string, start: string | null) {
  return run("propose_time", { p_booking_id: bookingId, p_date: date, p_start: start });
}

/** Yes or no to a time. The time that was on the screen goes along, so
 *  that nobody agrees to one that the other side has just changed */
export async function answerTime(bookingId: string, yes: boolean, date: string, start: string | null) {
  return run("answer_time", { p_booking_id: bookingId, p_yes: yes, p_date: date, p_start: start });
}

/** Demo: the customer plays a made-up professional who answers a proposal, or makes one */
export async function playOtherTime(bookingId: string, play: "yes" | "no" | "propose"): Promise<BookingResult> {
  if (!SITE_IS_DEMO) return { ok: false, error: "failed" };
  return run("try_other_time", { p_booking_id: bookingId, p_play: play });
}

/** The yearly service reminder. `next` is the day of the next one, null when off */
export async function setServiceReminder(categoryId: string, on: boolean, bookingId?: string): Promise<{ ok: true; next: string | null } | { ok: false }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_service_reminder", { p_category_id: categoryId, p_on: on, p_booking_id: bookingId ?? null });
  if (error) {
    console.error("[booking] set_service_reminder:", error.message);
    return { ok: false };
  }
  return { ok: true, next: (data as string | null) ?? null };
}

/** Demo: the customer plays the answer of a made-up professional */
export async function playAnswer(bookingId: string, accept: boolean): Promise<BookingResult> {
  if (!SITE_IS_DEMO) return { ok: false, error: "failed" };
  return run("try_booking_answer", { p_booking_id: bookingId, p_accept: accept });
}
