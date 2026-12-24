// =============================================================
// app/actions/staff.ts
// =============================================================
// Server Actions of the admin panel for staff groups, members and the
// things staff do to professionals, payments and reports.
//
// Each one calls a function of migration 028. That function checks the
// caller's rights and writes the history, so there is nothing to
// bypass by calling these directly.
// =============================================================

"use server";

import { revalidatePath } from "next/cache";
import type { Grant } from "@/lib/access/permissions";
import { nearestListed } from "@/lib/areas";
import { settlementById } from "@/lib/settlements";
import type { ReviewReason } from "@/lib/review-reasons";
import type { StopReason } from "@/lib/stop-reasons";
import { createClient } from "@/lib/supabase/server";

export type StaffResult = { ok: true } | { ok: false; message: string };

/** What the database functions raise, in words */
const REASONS: Record<string, string> = {
  not_allowed:       "Δεν έχεις δικαίωμα για αυτό.",
  own_profile:       "Είναι το δικό σου προφίλ. Πρέπει να το κάνει κάποιος άλλος.",
  own_review:        "Είναι δική σου κριτική. Πρέπει να το κάνει κάποιος άλλος.",
  review_changed:    "Κάποιος άλλος το έκανε ήδη. Άνοιξε ξανά τη σελίδα.",
  reason_needed:     "Διάλεξε πρώτα την αιτία.",
  note_needed:       "Γράψε δυο λόγια πρώτα.",
  too_long:          "Το κείμενο είναι πολύ μεγάλο. Γράψε το πιο σύντομα.",
  case_changed:      "Κάποιος άλλος το έκανε ήδη. Άνοιξε ξανά τη σελίδα.",
  too_many:          "Έκρυψες ήδη πέντε προφίλ σήμερα. Ειδοποίησε έναν Global admin.",
  not_pending:       "Η πληρωμή έχει ήδη αλλάξει. Άνοιξε ξανά τη σελίδα.",
  area_chosen:       "Την έχουν ήδη διαλέξει επαγγελματίες, οπότε δεν βγαίνει.",
  not_found:         "Δεν βρέθηκε. Άνοιξε ξανά τη σελίδα.",
  bad_name:          "Γράψε όνομα ομάδας, έως 40 γράμματα.",
  name_taken:        "Υπάρχει ήδη ομάδα με αυτό το όνομα.",
  bad_grant:         "Κάποιο δικαίωμα δεν είναι σωστό. Άνοιξε ξανά τη σελίδα.",
  bad_email:         "Γράψε ένα σωστό email.",
  has_members:       "Η ομάδα έχει μέλη. Βγάλε πρώτα τα μέλη και μετά διάγραψέ την.",
  last_global_admin: "Είναι ο τελευταίος Global admin. Πρόσθεσε πρώτα έναν άλλο.",
};

async function call(name: string, args: Record<string, unknown>): Promise<{ data: unknown; failed: StaffResult | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (!error) {
    revalidatePath("/[locale]/admin", "page");
    return { data, failed: null };
  }
  const message = REASONS[error.message];
  if (!message) console.error(`[staff] ${name}:`, error.message);
  return { data: null, failed: { ok: false, message: message ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." } };
}

// ── Professionals, payments, reports ──────────────────────────
/** For a ban: the reason and a few words, which the professional reads (migration 155), and whether the
 *  booked appointments are cancelled too (131). For "active": the profile says that they were a member before */
export async function setProfessionalStatus(id: string, status: "active" | "banned", more: {
  cancelJobs?: boolean; reason?: StopReason; note?: string; wasMember?: boolean;
} = {}): Promise<StaffResult> {
  return (await call("staff_set_professional_status", {
    p_professional_id: id, p_status: status, p_cancel_jobs: more.cancelJobs ?? false,
    p_reason: more.reason ?? null, p_note: more.note ?? null, p_was_member: more.wasMember ?? false,
  })).failed ?? { ok: true };
}

/** The profile stays hidden, and this is what we answer to the objection */
export async function answerObjection(caseId: string, answer: string): Promise<StaffResult> {
  return (await call("staff_answer_objection", { p_case_id: caseId, p_answer: answer })).failed ?? { ok: true };
}

/** No new requests until somebody decides. The profile and what is booked stay (migration 158) */
export async function pauseRequests(caseId: string): Promise<StaffResult> {
  return (await call("staff_pause_requests", { p_case_id: caseId })).failed ?? { ok: true };
}

/** A new name or phone that waited (migration 156) */
export async function decideDetails(caseId: string, yes: boolean): Promise<StaffResult> {
  return (await call("staff_decide_details", { p_case_id: caseId, p_yes: yes })).failed ?? { ok: true };
}

// ── Danger: the right pros.hide ───────────────────────────────
export interface FoundProfile { id: string; name: string; slug: string | null; category_id: string; city: string | null; status: string; mine: boolean }

export async function findProfile(text: string): Promise<{ ok: true; found: FoundProfile[] } | { ok: false; message: string }> {
  const { data, failed } = await call("staff_find_profile", { p_text: text });
  if (failed && !failed.ok) return failed;
  return { ok: true, found: data as FoundProfile[] };
}

export async function hideProfile(id: string, why: string): Promise<StaffResult> {
  return (await call("staff_hide_profile", { p_professional_id: id, p_why: why })).failed ?? { ok: true };
}

export async function undoHide(id: string): Promise<StaffResult> {
  return (await call("staff_undo_hide", { p_professional_id: id })).failed ?? { ok: true };
}

/** How many customers a ban would touch: booked appointments still to come, and open requests */
export async function comingJobs(id: string): Promise<{ ok: true; jobs: number; requests: number } | { ok: false; message: string }> {
  const { data, failed } = await call("staff_coming_jobs", { p_professional_id: id });
  if (failed && !failed.ok) return failed;
  const [row] = data as { jobs: number; requests: number }[];
  return { ok: true, jobs: row.jobs, requests: row.requests };
}

export async function verifyPayment(subscriptionId: string): Promise<StaffResult> {
  return (await call("staff_verify_payment", { p_subscription_id: subscriptionId })).failed ?? { ok: true };
}

export async function setReportStatus(id: string, status: "pending" | "reviewed" | "resolved" | "dismissed"): Promise<StaffResult> {
  return (await call("staff_set_report_status", { p_report_id: id, p_status: status })).failed ?? { ok: true };
}

/** One of the four reasons of the reviews policy; the customer is told (migration 105) */
export async function takeDownReview(reviewId: string, reason: ReviewReason, note: string): Promise<StaffResult> {
  return (await call("staff_take_down_review", { p_review_id: reviewId, p_reason: reason, p_note: note })).failed ?? { ok: true };
}

export async function restoreReview(reviewId: string): Promise<StaffResult> {
  return (await call("staff_restore_review", { p_review_id: reviewId })).failed ?? { ok: true };
}

/** A service visitors asked for, put aside or shown again (migration 115) */
export async function hideMissingService(key: string, hidden: boolean): Promise<StaffResult> {
  return (await call("staff_hide_missing_service", { p_key: key, p_hidden: hidden })).failed ?? { ok: true };
}

// ── Groups and members (Global admin) ─────────────────────────
export async function saveGroup(input: { id: string | null; name: string; description: string; grants: Grant[] }): Promise<StaffResult> {
  return (await call("save_staff_group", {
    p_id: input.id, p_name: input.name, p_description: input.description, p_grants: input.grants,
  })).failed ?? { ok: true };
}

export async function deleteGroup(id: string): Promise<StaffResult> {
  return (await call("delete_staff_group", { p_id: id })).failed ?? { ok: true };
}

/** "added": has an account already. "invited": gets the rights at the first sign-in. "already": was in this group. */
export type AddedAs = "added" | "invited" | "already";

export async function addMember(email: string, groupId: string): Promise<{ ok: true; as: AddedAs } | { ok: false; message: string }> {
  const { data, failed } = await call("add_staff_member", { p_email: email, p_role_id: groupId });
  if (failed && !failed.ok) return failed;
  return { ok: true, as: data as AddedAs };
}

export async function removeMember(userId: string, groupId: string): Promise<StaffResult> {
  return (await call("remove_staff_member", { p_user_id: userId, p_role_id: groupId })).failed ?? { ok: true };
}

export async function cancelInvitation(id: string): Promise<StaffResult> {
  return (await call("cancel_staff_invitation", { p_id: id })).failed ?? { ok: true };
}

// ── Villages that customers searched for (migration 121) ──────
/** Into the areas professionals choose from. Name and position come from our list, not from the browser. */
export async function addArea(settlementId: number): Promise<StaffResult> {
  const village = settlementById(`gn-${settlementId}`);
  if (!village) return { ok: false, message: REASONS.not_found };
  const next = nearestListed(village); // it appears in the picker beside the areas around it
  return (await call("staff_add_area", {
    p_settlement_id: settlementId, p_name: village.name, p_place: village.where || null,
    p_region: next?.region ?? "ellada", p_side: next?.side ?? null, p_lat: village.lat, p_lng: village.lng,
  })).failed ?? { ok: true };
}

export async function removeArea(settlementId: number): Promise<StaffResult> {
  return (await call("staff_remove_area", { p_settlement_id: settlementId })).failed ?? { ok: true };
}

export async function hideMissingPlace(settlementId: number, hidden: boolean): Promise<StaffResult> {
  return (await call("staff_hide_missing_place", { p_settlement_id: settlementId, p_hidden: hidden })).failed ?? { ok: true };
}
