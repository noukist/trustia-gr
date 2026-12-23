// =============================================================
// components/profile/BookingEmailsSetting.tsx
// =============================================================
// On/off switch for the emails about bookings. On unless the person
// says otherwise, with a word on why it is worth keeping on.
//
// Shown in "My bookings" (customers) and in the bookings tab of the
// dashboard (professionals). Emails link here with #booking-emails.
//
// Off = a row in email_unsubscribes; each person can write only their own.
// News and offers are a separate choice (customers.marketing_consent).
// =============================================================

"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

export default function BookingEmailsSetting({ initialOn, forProfessional = false }: {
  initialOn:        boolean;
  forProfessional?: boolean;
}) {
  const say = useSay();
  const [on,     setOn]     = useState(initialOn);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function change(next: boolean) {
    setOn(next); // at once; put back below if it is not saved
    setSaving(true);
    setFailed(false);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const table = supabase.from("email_unsubscribes");
    const { error } = !user ? { error: true }
      : next
        ? await table.delete().eq("user_id", user.id)
        : await table.insert({ user_id: user.id, email: user.email ?? "", reason: "booking_emails" });
    // 23505: it was already off, e.g. from another tab
    if (error && !(typeof error === "object" && error.code === "23505")) {
      setOn(!next);
      setFailed(true);
    }
    setSaving(false);
  }

  return (
    <section
      id="booking-emails"
      style={{
        scrollMarginTop: "6rem", padding: "1rem 1.25rem", borderRadius: "14px",
        border: "1.5px solid var(--color-border)", backgroundColor: "var(--color-bg-elevated)",
      }}
    >
      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: "pointer" }}>
        <Mail size={20} aria-hidden="true" style={{ color: "var(--color-primary-text)", flexShrink: 0 }} />
        <span style={{ flex: 1, fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
          {say("Email για τις κρατήσεις μου", "Emails about my bookings")}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={saving}
          onChange={(e) => change(e.target.checked)}
          aria-describedby="booking-emails-why"
          style={{ width: "22px", height: "22px", accentColor: "var(--color-primary)", cursor: "pointer", flexShrink: 0 }}
        />
      </label>
      <p id="booking-emails-why" aria-live="polite" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        {on
          ? forProfessional
            ? say("Κράτησέ το ανοιχτό: έτσι μαθαίνεις αμέσως ότι κάποιος ζήτησε ραντεβού.", "Keep it on: this is how you hear at once that someone asked for an appointment.")
            : say("Κράτησέ το ανοιχτό: έτσι επιβεβαιώνονται οι κρατήσεις σου.", "Keep it on: this is how your bookings are confirmed.")
          : say("Είναι κλειστό. Θα μαθαίνεις τα νέα μόνο όταν μπαίνεις στο Trustia, οπότε μπορεί να χάσεις κάποια απάντηση.", "It is off. You will only hear the news when you visit Trustia, so you may miss an answer.")}
      </p>
      {failed && (
        <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
          {say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
        </p>
      )}
    </section>
  );
}
