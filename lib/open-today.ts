// =============================================================
// lib/open-today.ts
// =============================================================
// Who works today, from the calendar the professionals fill in
// themselves (availability_slots). Only professionals with online
// booking have one, so nobody else can be shown as working today:
// we would be guessing.
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

/** Date, weekday (0 = Sunday, as in the table) and time in Greece, whatever the server's zone */
export function nowInGreece(now = new Date()): { date: string; day: number; time: string } {
  const part = (options: Intl.DateTimeFormatOptions, locale = "en-GB") =>
    new Intl.DateTimeFormat(locale, { timeZone: "Europe/Athens", ...options }).format(now);
  const date = part({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA"); // YYYY-MM-DD
  return {
    date,
    day:  new Date(`${date}T12:00:00Z`).getUTCDay(),
    time: part({ hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }),
  };
}

/** On holiday today? Both days count, by the date in Greece: "until the 5th" ends when the 5th ends */
export function isOnVacation(p: { vacation_start: string | null; vacation_end: string | null }, today = nowInGreece().date): boolean {
  return !!p.vacation_start && !!p.vacation_end && p.vacation_start <= today && today <= p.vacation_end;
}

/** Ids of the professionals who still have working hours left today; `only` limits it to one of them */
export async function openToday(supabase: SupabaseClient, only?: string): Promise<Set<string>> {
  const { date, day, time } = nowInGreece();
  const rows = (blocked: boolean) =>
    fetchAll<{ professional_id: string }>((from, to) => {
      let query = supabase.from("availability_slots").select("professional_id").eq("is_blocked", blocked);
      query = blocked ? query.eq("blocked_date", date) : query.eq("day_of_week", day).gt("end_time", time);
      if (only) query = query.eq("professional_id", only);
      return query.order("id").range(from, to);
    });
  const [working, away] = await Promise.all([rows(false), rows(true)]);
  const open = new Set(working.data.map((r) => r.professional_id));
  for (const r of away.data) open.delete(r.professional_id);
  return open;
}
