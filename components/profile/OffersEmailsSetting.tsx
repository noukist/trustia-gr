// =============================================================
// components/profile/OffersEmailsSetting.tsx
// =============================================================
// On/off switch for news and offers by email. Off unless the person
// said yes. Every change is kept with its date (lib/consent.ts).
// =============================================================

"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Tag } from "lucide-react";
import EmailSwitch from "@/components/profile/EmailSwitch";
import { OFFERS_TEXT, saveOffersAnswer } from "@/lib/consent";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

export default function OffersEmailsSetting({ initialOn }: { initialOn: boolean }) {
  const say    = useSay();
  const locale = useLocale();
  const [on,     setOn]     = useState(initialOn);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function change(next: boolean) {
    setOn(next); // at once; put back below if it is not saved
    setSaving(true);
    setFailed(false);
    if (!(await saveOffersAnswer(createClient(), next, "settings", locale))) {
      setOn(!next);
      setFailed(true);
    }
    setSaving(false);
  }

  return (
    <EmailSwitch
      id="offers-emails"
      icon={Tag}
      title={say("Νέα και προσφορές", "News and offers")}
      on={on} saving={saving} failed={failed} onChange={change}
    >
      {/* The exact text of the consent, not a paraphrase */}
      {say(OFFERS_TEXT.el, OFFERS_TEXT.en)}
    </EmailSwitch>
  );
}
