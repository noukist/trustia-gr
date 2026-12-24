// =============================================================
// app/actions/standing.ts
// =============================================================
// What a professional can do when a profile was stopped, or when a
// customer troubles them. The database decides (migrations 155, 157);
// here its short words become { ok } or { ok: false, error }.
// =============================================================

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const KNOWN = ["empty", "too_long", "already_said", "not_yours", "already_reported", "too_many", "reason_needed"] as const;
export type StandingError  = (typeof KNOWN)[number] | "signed_out" | "failed";
export type StandingResult = { ok: true } | { ok: false; error: StandingError };

async function run(fn: string, args: Record<string, unknown>, page: string): Promise<StandingResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    const known = KNOWN.find((code) => error.message === code);
    if (!known) console.error(`[standing] ${fn}:`, error.message);
    return { ok: false, error: known ?? "failed" };
  }
  revalidatePath(page, "page");
  return { ok: true };
}

/** One objection for each stop */
export async function objectToStop(text: string): Promise<StandingResult> {
  return run("object_to_stop", { p_text: text }, "/[locale]/dashboard");
}

export async function blockCustomer(bookingId: string, on: boolean): Promise<StandingResult> {
  return run("block_customer", { p_booking_id: bookingId, p_on: on }, "/[locale]/bookings/[id]");
}

export type CustomerReason = "customer_danger" | "customer_abuse" | "customer_fake";
export async function reportCustomer(bookingId: string, reason: CustomerReason, details: string): Promise<StandingResult> {
  return run("report_customer", { p_booking_id: bookingId, p_reason: reason, p_details: details }, "/[locale]/bookings/[id]");
}
