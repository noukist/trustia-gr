// =============================================================
// components/dashboard/HolidayJobs.tsx
// =============================================================
// Under the holiday dates of a professional: the appointments and
// requests that already fall on those days. A holiday stops new requests
// but touches nothing that is there, so without this list a customer
// would wait for somebody who is away.
//
// We change nothing by ourselves: each line opens its booking, where the
// professional proposes another time, cancels, or leaves it as it is.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { CalendarClock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { statusLabel, timeLabel } from "@/lib/bookings";
import { nowInGreece } from "@/lib/open-today";
import { useSay } from "@/lib/say";
import { createClient } from "@/lib/supabase/client";

interface Job { id: string; booking_date: string; start_time: string | null; arrival_minutes: number | null; status: string; customer_name: string | null }

export default function HolidayJobs({ professionalId, from, to }: { professionalId: string; from: string; to: string }) {
  const say = useSay();
  const en  = useLocale() === "en";
  /** For which days the answer is, so that an old one never shows under new dates */
  const [found, setFound] = useState<{ days: string; jobs: Job[]; failed: boolean } | null>(null);
  const days = from && to && from <= to ? `${from} ${to}` : "";

  useEffect(() => {
    if (!days) return;
    let old = false;
    const today = nowInGreece().date;
    createClient().from("bookings").select("id, booking_date, start_time, arrival_minutes, status, customer_name")
      .eq("professional_id", professionalId).in("status", ["pending", "confirmed"]).is("deleted_at", null)
      .gte("booking_date", from > today ? from : today).lte("booking_date", to)
      .order("booking_date").order("start_time").limit(50)
      .then(({ data, error }) => { if (!old) setFound({ days, jobs: data ?? [], failed: !!error }); });
    return () => { old = true; };
  }, [professionalId, from, to, days]);

  const jobs = found && found.days === days ? found.jobs : [];
  return (
    <div role="status">
      {!!days && found?.days === days && found.failed && (
        <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", color: "var(--color-danger-text)" }}>
          {say("Δεν μπορέσαμε να δούμε αν έχεις ραντεβού αυτές τις μέρες. Κοίτα τις κρατήσεις σου.", "We could not check for appointments on these days. Please look at your bookings.")}
        </p>
      )}
      {jobs.length > 0 && (
        <div style={{ marginTop: "0.875rem", padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-warning-bg)", color: "var(--color-text)", fontSize: "0.9375rem", lineHeight: 1.5 }}>
          <p style={{ margin: 0, display: "flex", gap: "0.5rem", fontWeight: 700 }}>
            <CalendarClock size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.2rem" }} />
            {say("Έχεις ήδη πελάτες αυτές τις μέρες", "You already have customers on these days")}
          </p>
          <p style={{ margin: "0.25rem 0 0.5rem", fontSize: "0.875rem" }}>
            {say("Οι διακοπές δεν τους ακυρώνουν. Άνοιξε το καθένα και πρότεινε άλλη ώρα ή ακύρωσέ το.", "The holiday does not cancel them. Open each one and propose another time, or cancel it.")}
          </p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {jobs.map((job) => (
              <li key={job.id}>
                {/* A new tab: the dates in this form may not be saved yet */}
                <Link href={`/bookings/${job.id}`} target="_blank" style={{ display: "block", padding: "0.5rem 0", color: "var(--color-primary-text)", fontWeight: 600, overflowWrap: "anywhere" }}>
                  {timeLabel(job.booking_date, job.start_time, en, job.arrival_minutes)}, {job.customer_name?.trim() || say("Πελάτης", "Customer")} ({statusLabel(job.status, say)})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
