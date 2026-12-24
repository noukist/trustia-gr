// =============================================================
// lib/slots.ts
// =============================================================
// The free hours of a professional with a calendar, for one day. Used by
// the booking form and by "another time" (components/booking/OtherTimeForm).
//
// It only decides what to offer. Whether an hour can really be taken is
// decided by the database when it is sent (migrations 022, 031, 041).
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOnVacation, nowInGreece } from "@/lib/open-today";

/** Parse "HH:MM:SS" or "HH:MM" into total minutes since midnight */
export function timeToMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** Format minutes since midnight as "HH:MM" */
export function minToTime(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Generate all possible start times (as "HH:MM") for a service block of
 * `durationMin` minutes, stepping every 30 min within the availability
 * window, excluding any slot that overlaps with an existing booking.
 */
function generateSlots(
  windowStart:   string,
  windowEnd:     string,
  durationMin:   number,
  booked: Array<{ start_time: string; end_time: string }>,
): string[] {
  const winStart = timeToMin(windowStart);
  const winEnd   = timeToMin(windowEnd);
  const slots: string[] = [];

  for (let s = winStart; s + durationMin <= winEnd; s += 30) {
    const e = s + durationMin;
    const overlaps = booked.some(({ start_time, end_time }) => {
      const bs = timeToMin(start_time);
      const be = timeToMin(end_time);
      return s < be && e > bs; // half-open interval overlap
    });
    if (!overlaps) slots.push(minToTime(s));
  }

  return slots;
}

/** Start times that still have room. Throws when they cannot be read */
export async function freeSlots(
  supabase: SupabaseClient, professionalId: string, date: string, durationMin: number,
): Promise<string[]> {
  const dayOfWeek = new Date(date + "T12:00:00").getDay(); // use noon to avoid TZ issues

  // Parallel: availability windows, date blocks, existing bookings
  const [availRes, blockedRes, bookedRes] = await Promise.all([
    // Recurring availability windows for this day of week
    supabase
      .from("availability_slots")
      .select("start_time, end_time")
      .eq("professional_id", professionalId)
      .eq("day_of_week", dayOfWeek)
      .eq("is_blocked", false),
    // Specific-date blocks (professional marked this day off)
    supabase
      .from("availability_slots")
      .select("id")
      .eq("professional_id", professionalId)
      .eq("blocked_date", date)
      .eq("is_blocked", true),
    // Taken hours of this date. A customer may not read the bookings of
    // others, so this function returns the hours only (migration 022).
    supabase.rpc("busy_times", { p_professional_id: professionalId, p_date: date }),
  ]);
  // Without this, a lost connection would look like a full day
  const error = availRes.error ?? blockedRes.error ?? bookedRes.error;
  if (error) throw error;

  // If the date is specifically blocked, no slots available
  if (blockedRes.data?.length) return [];

  const booked = (bookedRes.data ?? []) as Array<{ start_time: string; end_time: string }>;
  const slots  = (availRes.data ?? []).flatMap((w) => generateSlots(w.start_time, w.end_time, durationMin, booked));

  // Deduplicate (two overlapping windows could produce the same slot)
  // and leave out the hours of today that have already passed
  const now = nowInGreece();
  return [...new Set(slots)].sort().filter((slot) => date !== now.date || slot > now.time);
}

/** How far ahead, and how many working days, nextFreeDays() looks before it gives up */
const LOOK_DAYS = 60, LOOK_WORKING_DAYS = 12;

/**
 * The first days that still have room, so that nobody has to guess which days
 * somebody works. `works` is false when no hours have been set at all.
 * Throws when they cannot be read.
 */
export async function nextFreeDays(
  supabase: SupabaseClient, professionalId: string, durationMin: number, count = 4,
): Promise<{ works: boolean; days: string[] }> {
  const [rows, person] = await Promise.all([
    supabase.from("availability_slots").select("day_of_week, blocked_date, is_blocked").eq("professional_id", professionalId),
    supabase.from("professionals").select("vacation_start, vacation_end").eq("id", professionalId).maybeSingle(),
  ]);
  const error = rows.error ?? person.error;
  if (error) throw error;

  const all      = (rows.data ?? []) as Array<{ day_of_week: number | null; blocked_date: string | null; is_blocked: boolean }>;
  const weekdays = new Set(all.filter((r) => !r.is_blocked).map((r) => r.day_of_week));
  const off      = new Set(all.filter((r) => r.is_blocked).map((r) => r.blocked_date));
  const away     = person.data as { vacation_start: string | null; vacation_end: string | null } | null;

  const today = Date.parse(`${nowInGreece().date}T12:00:00Z`);
  const working = Array.from({ length: LOOK_DAYS }, (_, i) => new Date(today + i * 86_400_000).toISOString().slice(0, 10))
    .filter((day) => weekdays.has(new Date(`${day}T12:00:00Z`).getUTCDay()) && !off.has(day) && !(away && isOnVacation(away, day)))
    .slice(0, LOOK_WORKING_DAYS);

  // A few at a time: usually the first ones are free and the rest are never asked
  const days: string[] = [];
  for (let i = 0; i < working.length && days.length < count; i += count) {
    const some  = working.slice(i, i + count);
    const hours = await Promise.all(some.map((day) => freeSlots(supabase, professionalId, day, durationMin)));
    days.push(...some.filter((_, n) => hours[n].length > 0));
  }
  return { works: weekdays.size > 0, days: days.slice(0, count) };
}
