// =============================================================
// components/professional/LateHourNote.tsx
// =============================================================
// In the booking forms: a request late in the evening for the next
// morning may be read too late, so we say so before it is sent. The
// request can still be sent; the phone number is on the profile behind.
// =============================================================

"use client";

import { MoonStar } from "lucide-react";
import { mayBeSeenTooLate } from "@/lib/bookings";
import { useSay } from "@/lib/say";

export default function LateHourNote({ date, time }: { date: string; time: string | null }) {
  const say = useSay();
  // role="status" must be there before its text, or screen readers miss it
  return (
    <div role="status">
      {mayBeSeenTooLate(date, time) && (
        <p style={{
          display: "flex", gap: "0.5rem", margin: 0, padding: "0.75rem 1rem", borderRadius: "10px",
          backgroundColor: "var(--color-warning-bg)", color: "var(--color-warning-text)", fontSize: "0.875rem", lineHeight: 1.5,
        }}>
          <MoonStar size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.15rem" }} />
          <span>{say(
            "Είναι αργά και το αίτημα μπορεί να μη διαβαστεί έγκαιρα. Στείλ' το, αλλά πάρε και τηλέφωνο. Ο αριθμός είναι στο προφίλ.",
            "It is late and the request may not be read in time. Send it, but call too. The number is on the profile.",
          )}</span>
        </p>
      )}
    </div>
  );
}
