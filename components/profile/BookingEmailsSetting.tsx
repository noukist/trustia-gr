// =============================================================
// components/profile/BookingEmailsSetting.tsx
// =============================================================
// On/off switch for the emails about bookings. On unless the person
// says otherwise, with a word on why it is worth keeping on.
//
// Shown in "My bookings" (customers) and in the bookings tab of the
// dashboard (professionals). Emails link here with #booking-emails.
//
// Emails about the end or the price of a subscription ignore it.
// Off = a row in email_unsubscribes; each person can write only their own.
// News and offers are a separate choice: OffersEmailsSetting.tsx.
// =============================================================

"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import EmailSwitch from "@/components/profile/EmailSwitch";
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
    <EmailSwitch
      id="booking-emails"
      icon={Mail}
      title={say("Email για τις κρατήσεις μου", "Emails about my bookings")}
      on={on} saving={saving} failed={failed} onChange={change}
    >
      {on
        ? forProfessional
          ? say("Κράτησέ το ανοιχτό: έτσι μαθαίνεις αμέσως ότι κάποιος ζήτησε ραντεβού.", "Keep it on: this is how you hear at once that someone asked for an appointment.")
          : say("Κράτησέ το ανοιχτό: έτσι επιβεβαιώνονται οι κρατήσεις σου.", "Keep it on: this is how your bookings are confirmed.")
        : say("Είναι κλειστό. Θα μαθαίνεις τα νέα μόνο όταν μπαίνεις στο Trustia, οπότε μπορεί να χάσεις κάποια απάντηση.", "It is off. You will only hear the news when you visit Trustia, so you may miss an answer.")}
      {/* As in the email function: "always" in template.ts */}
      {forProfessional && " " + say("Τα email για τη λήξη και την τιμή της συνδρομής σου έρχονται πάντα.", "Emails about the end and the price of your subscription always arrive.")}
    </EmailSwitch>
  );
}
