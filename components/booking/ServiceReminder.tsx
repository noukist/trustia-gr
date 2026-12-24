// =============================================================
// components/booking/ServiceReminder.tsx
// =============================================================
// The switch of one yearly service reminder. Off until the customer
// turns it on: that press is why we may write to them at all.
//
// Shown in "My bookings" (one for each season) and on the page of a
// finished job; from there the reminder also offers the same person.
// =============================================================

"use client";

import { useRef, useState, useTransition } from "react";
import { BellRing } from "lucide-react";
import { useLocale } from "next-intl";
import { setServiceReminder } from "@/app/actions/booking";
import { dayLabel } from "@/lib/bookings";
import { SEASONS } from "@/lib/reminders";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { useSay } from "@/lib/say";

export default function ServiceReminder({ categoryId, bookingId, initialNext }: {
  categoryId:  string;
  /** The finished job it was asked from */
  bookingId?:  string;
  /** The day of the next reminder; null when it is off */
  initialNext: string | null;
}) {
  const say = useSay();
  const en  = useLocale() === "en";
  const [next,   setNext]   = useState(initialNext);
  const [failed, setFailed] = useState(false);
  const [saving, startSaving] = useTransition();
  const season = SEASONS[categoryId];
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, next, !saving);

  function change(on: boolean) {
    setFailed(false);
    startSaving(async () => {
      const answer = await setServiceReminder(categoryId, on, bookingId).catch(() => null);
      if (answer?.ok) setNext(answer.next); else setFailed(true);
    });
  }

  return (
    <div ref={box}>
      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: saving ? "wait" : "pointer", minHeight: "44px" }}>
        <BellRing size={20} aria-hidden="true" style={{ color: "var(--color-primary)", flexShrink: 0 }} />
        <span style={{ flex: 1, fontSize: "0.9375rem", color: "var(--color-text)" }}>
          <strong>{en ? season.en : season.el}</strong>, {en ? season.monthEn : season.monthEl}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={!!next}
          disabled={saving}
          onChange={(e) => change(e.target.checked)}
          style={{ width: "22px", height: "22px", accentColor: "var(--color-primary)", cursor: "inherit", flexShrink: 0 }}
        />
      </label>
      <p role={failed ? "alert" : "status"} style={{ margin: 0, paddingLeft: "2rem", fontSize: "0.8125rem", lineHeight: 1.5, color: failed ? "var(--color-danger)" : "var(--color-text-muted)" }}>
        {saving ? say("Αποθηκεύεται…", "Saving…")
          : failed ? say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")
          : next ? say(`Θα σου το θυμίσουμε: ${dayLabel(next, false)}.`, `We will remind you: ${dayLabel(next, true)}.`)
          : ""}
      </p>
    </div>
  );
}
