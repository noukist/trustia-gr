// =============================================================
// components/dashboard/WaitingRequests.tsx
// =============================================================
// The first thing in the dashboard: customers who wait for an answer. Without
// this the overview only counted bookings, and a request could run out unseen.
// It never asks how a job went: Trustia is not the middleman.
//
// Nothing waits: nothing is shown. Server Component; the professional may
// read these rows anyway.
// =============================================================

import { ChevronRight, Hourglass } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { dayLabel, momentLabel } from "@/lib/bookings";
import { createClient } from "@/lib/supabase/server";
import type { Say } from "@/lib/say";

interface Row {
  id: string; customer_name: string | null; booking_date: string; start_time: string | null;
  response_deadline: string | null; proposed_by: string | null;
}

/** So many by name. The rest are one press away, in the list */
const SHOWN = 3;

export default async function WaitingRequests({ professionalId, en }: { professionalId: string; en: boolean }) {
  const say: Say = (greek, english) => (en ? english : greek);
  const supabase = await createClient();
  const { data, error } = await supabase.from("bookings")
    .select("id, customer_name, booking_date, start_time, response_deadline, proposed_by")
    .eq("professional_id", professionalId)
    .in("status", ["pending", "confirmed"]).or("status.eq.pending,proposed_by.eq.customer")
    .order("response_deadline", { ascending: true }).limit(50);
  if (error) console.error("[WaitingRequests]", error.message);

  // Another time that the professional proposed waits for the customer, not for them
  const waiting = ((data ?? []) as Row[]).filter((b) => b.proposed_by !== "professional");
  if (waiting.length === 0) return null;
  const someone = say("Πελάτης", "A customer");

  return (
    <section aria-labelledby="waiting-title" style={{ padding: "1.125rem 1.25rem 0.5rem", borderRadius: "var(--corner)", border: "2px solid var(--color-primary)", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)" }}>
      <h2 id="waiting-title" style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 800 }}>
        <Hourglass size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
        {waiting.length === 1 ? say("Σε περιμένει ένας πελάτης", "A customer is waiting for you") : say(`Σε περιμένουν ${waiting.length} πελάτες`, `${waiting.length} customers are waiting for you`)}
      </h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {waiting.slice(0, SHOWN).map((b) => (
          <li key={b.id}>
            <Link href={`/bookings/${b.id}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", minHeight: "52px", padding: "0.375rem 0", color: "inherit", textDecoration: "none" }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                <span style={{ display: "block", fontSize: "0.9375rem", fontWeight: 700 }}>{b.customer_name || someone}, {dayLabel(b.booking_date, en)}</span>
                <span style={{ display: "block", fontSize: "0.8125rem", lineHeight: 1.5 }}>
                  {b.response_deadline ? `${say("Απάντησε έως:", "Answer by:")} ${momentLabel(b.response_deadline, en)}` : say("Θέλει απάντηση", "Needs an answer")}
                </span>
              </span>
              <ChevronRight size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
            </Link>
          </li>
        ))}
      </ul>
      {waiting.length > SHOWN && (
        <Link href="/dashboard?tab=bookings" style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", fontSize: "0.875rem", fontWeight: 700, color: "inherit" }}>
          {say("Δες τα όλα", "See all of them")}
        </Link>
      )}
    </section>
  );
}
