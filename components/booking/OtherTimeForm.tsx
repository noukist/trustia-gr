// =============================================================
// components/booking/OtherTimeForm.tsx
// =============================================================
// "Can you do another time?": a day and an hour to propose.
//
//   A customer of a professional with a calendar picks from the free hours.
//   Everybody else writes the hour; without a calendar it may stay empty.
//
// What the answer does is decided in the database: propose_time() in
// migration 041. The parent sends it and shows how it went.
// =============================================================

"use client";

import { useRef, useState } from "react";
import { useLocale } from "next-intl";
import FreeDays from "@/components/booking/FreeDays";
import Button from "@/components/ui/Button";
import { timeLabel, type BookingSide } from "@/lib/bookings";
import { nowInGreece } from "@/lib/open-today";
import { useSay } from "@/lib/say";
import { freeSlots, timeToMin } from "@/lib/slots";
import { createClient } from "@/lib/supabase/client";

export interface TimedBooking {
  professional_id: string; booking_mode: string;
  booking_date: string; start_time: string | null; end_time: string | null; arrival_minutes: number | null;
}

export default function OtherTimeForm({ booking, side, booked, working, onSend, onBack }: {
  booking: TimedBooking;
  side:    BookingSide;
  /** There is already an agreed time, which stands until the other side says yes */
  booked:  boolean;
  working: boolean;
  onSend:  (date: string, start: string | null) => void;
  onBack:  () => void;
}) {
  const say = useSay();
  const en  = useLocale() === "en";
  const calendar  = booking.booking_mode === "full";
  const fromSlots = calendar && side === "customer";
  const [date,  setDate]  = useState("");
  // Often only the day changes, so the hour of now is filled in
  const [start, setStart] = useState(fromSlots ? "" : booking.start_time?.slice(0, 5) ?? "");
  const [slots, setSlots] = useState<string[] | "loading" | "failed" | null>(null);

  const minutes = booking.start_time && booking.end_time ? timeToMin(booking.end_time) - timeToMin(booking.start_time) : 30;
  const asked = useRef(""); // the day whose hours we wait for

  async function pickDay(day: string) {
    setDate(day);
    asked.current = day;
    if (!fromSlots) return;
    setStart("");
    if (!day) return setSlots(null);
    setSlots("loading");
    const found = await freeSlots(createClient(), booking.professional_id, day, minutes).catch(() => "failed" as const);
    if (asked.current === day) setSlots(found); // another day may have been picked meanwhile
  }

  const field: React.CSSProperties = {
    width: "100%", minWidth: 0, boxSizing: "border-box", padding: "0.625rem 0.75rem", minHeight: "44px", borderRadius: "8px",
    border: "1.5px solid var(--color-border)", fontSize: "1rem", fontFamily: "inherit", color: "var(--color-text)", backgroundColor: "var(--color-bg)",
  };
  const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "0.375rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)", flex: "1 1 160px", minWidth: 0 };
  const ready = !!date && (!!start || !calendar);

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (ready && !working) onSend(date, start || null); }}
      style={{ border: "1.5px solid var(--color-border)", borderRadius: "12px", padding: "1rem", display: "flex", flexDirection: "column", gap: "0.875rem", minWidth: 0 }}
    >
      <p style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)" }}>
        {say("Πότε σε βολεύει;", "When does it suit you?")}
        <span style={{ display: "block", marginTop: "0.25rem", fontSize: "0.8125rem", fontWeight: 400, lineHeight: 1.5, color: "var(--color-text-muted)" }}>
          {booked
            ? say("Το ραντεβού μένει όπως είναι μέχρι να συμφωνήσει και η άλλη πλευρά.", "The appointment stays as it is until the other side agrees.")
            : side === "customer"
              ? say("Το αίτημά σου αλλάζει μέρα και περιμένει απάντηση από την αρχή.", "Your request moves to the new day and waits for an answer from the start.")
              : say("Μόλις πει ναι ο πελάτης, το ραντεβού κλείνει.", "Once the customer says yes, it is booked.")}
        </span>
      </p>
      {fromSlots && <FreeDays professionalId={booking.professional_id} minutes={minutes} value={date} onPick={pickDay} />}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
        <label style={label}>
          {fromSlots ? say("Ή άλλη μέρα", "Or another day") : say("Μέρα", "Day")}
          <input type="date" required value={date} min={nowInGreece().date} onChange={(e) => pickDay(e.target.value)} style={field} />
        </label>
        {!fromSlots && (
          <label style={label}>
            {calendar ? say("Ώρα", "Time") : say("Ώρα (αν θέλεις)", "Time (optional)")}
            <input type="time" required={calendar} value={start} onChange={(e) => setStart(e.target.value)} style={field} />
          </label>
        )}
      </div>

      {fromSlots && slots !== null && (
        <div aria-live="polite">
          {slots === "loading" ? <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{say("Ψάχνουμε ελεύθερες ώρες…", "Looking for free hours…")}</p>
            : slots === "failed" ? <p role="alert" style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-danger)" }}>{say("Δεν φορτώθηκαν οι ώρες. Διάλεξε ξανά τη μέρα.", "The hours did not load. Choose the day again.")}</p>
            : slots.length === 0 ? <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{say("Καμία ελεύθερη ώρα εκείνη τη μέρα. Δοκίμασε άλλη.", "No free hours that day. Try another one.")}</p>
            : (
              <div role="group" aria-label={say("Ελεύθερες ώρες", "Free hours")} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                {slots.map((slot) => (
                  <Button key={slot} size="sm" variant={slot === start ? "primary" : "outline"} aria-pressed={slot === start} onClick={() => setStart(slot)}>{slot}</Button>
                ))}
              </div>
            )}
        </div>
      )}

      {/* In words, because the field of the browser may show 01/02 for 1 February */}
      {ready && <p aria-live="polite" style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-primary-dark)" }}>{timeLabel(date, start || null, en, booking.arrival_minutes)}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
        <Button type="submit" loading={working} disabled={!ready || working}>{say("Στείλε την πρόταση", "Send the proposal")}</Button>
        <Button variant="ghost" disabled={working} onClick={onBack}>{say("Πίσω", "Back")}</Button>
      </div>
    </form>
  );
}
