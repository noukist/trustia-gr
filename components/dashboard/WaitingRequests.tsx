// =============================================================
// components/dashboard/WaitingRequests.tsx
// =============================================================
// The first thing in the dashboard: customers who wait for an answer, and
// jobs whose day has passed and nobody said how they went. Without this the
// overview only counted bookings, and a request could run out unseen.
//
// Nothing waits: nothing is shown. Server Component; the professional may
// read these rows anyway.
// =============================================================

import { ChevronRight, Hourglass, ListChecks } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { canSayHappened, dayLabel, momentLabel } from "@/lib/bookings";
import { nowInGreece } from "@/lib/open-today";
import { createClient } from "@/lib/supabase/server";
import type { Say } from "@/lib/say";

interface Row {
  id: string; customer_name: string | null; booking_date: string; start_time: string | null;
  status: string; response_deadline: string | null; proposed_by: string | null; professional_happened: boolean | null;
}

/** So many by name. The rest are one press away, in the list */
const SHOWN = 3;

export default async function WaitingRequests({ professionalId, en }: { professionalId: string; en: boolean }) {
  const say: Say = (greek, english) => (en ? english : greek);
  const supabase = await createClient();
  const columns = "id, customer_name, booking_date, start_time, status, response_deadline, proposed_by, professional_happened";
  const mine = () => supabase.from("bookings").select(columns).eq("professional_id", professionalId);
  const [open, past] = await Promise.all([
    mine().in("status", ["pending", "confirmed"]).or("status.eq.pending,proposed_by.eq.customer").order("response_deadline", { ascending: true }).limit(50),
    mine().eq("status", "confirmed").is("professional_happened", null).lte("booking_date", nowInGreece().date).order("booking_date", { ascending: true }).limit(50),
  ]);
  if (open.error || past.error) console.error("[WaitingRequests]", (open.error ?? past.error)?.message);

  // Another time that the professional proposed waits for the customer, not for them
  const waiting = ((open.data ?? []) as Row[]).filter((b) => b.proposed_by !== "professional");
  const passed  = ((past.data ?? []) as Row[]).filter((b) => canSayHappened(b.booking_date, b.start_time) && !waiting.some((w) => w.id === b.id));
  const someone = say("Πελάτης", "A customer");

  const group = (id: string, Icon: typeof Hourglass, title: string, rows: Row[], line: (b: Row) => string) => rows.length > 0 && (
    <section aria-labelledby={id} style={{ padding: "1.125rem 1.25rem 0.5rem", borderRadius: "14px", border: "2px solid var(--color-accent)", backgroundColor: "var(--color-accent-bg)", color: "var(--color-text)" }}>
      <h2 id={id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 800 }}>
        <Icon size={20} aria-hidden="true" style={{ flexShrink: 0 }} />{title}
      </h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.slice(0, SHOWN).map((b) => (
          <li key={b.id}>
            <Link href={`/bookings/${b.id}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", minHeight: "52px", padding: "0.375rem 0", color: "inherit", textDecoration: "none" }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                <span style={{ display: "block", fontSize: "0.9375rem", fontWeight: 700 }}>{b.customer_name || someone}, {dayLabel(b.booking_date, en)}</span>
                <span style={{ display: "block", fontSize: "0.8125rem", lineHeight: 1.5 }}>{line(b)}</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && (
        <Link href="/dashboard?tab=bookings" style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", fontSize: "0.875rem", fontWeight: 700, color: "inherit" }}>
          {say("Δες τα όλα", "See all of them")}
        </Link>
      )}
    </section>
  );

  return (
    <>
      {group("waiting-title", Hourglass, waiting.length === 1 ? say("Σε περιμένει ένας πελάτης", "A customer is waiting for you") : say(`Σε περιμένουν ${waiting.length} πελάτες`, `${waiting.length} customers are waiting for you`), waiting,
        (b) => b.response_deadline ? `${say("Απάντησε έως:", "Answer by:")} ${momentLabel(b.response_deadline, en)}` : say("Θέλει απάντηση", "Needs an answer"))}
      {group("passed-title", ListChecks, say("Έγινε η δουλειά;", "Was the job done?"), passed,
        () => say("Πες μας, για να ζητήσουμε κριτική από τον πελάτη.", "Tell us, so that we ask the customer for a review."))}
    </>
  );
}
