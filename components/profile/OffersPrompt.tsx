// =============================================================
// components/profile/OffersPrompt.tsx
// =============================================================
// Asks once about news and offers. For signed-in people who were never
// asked: those who came with Google or Facebook, and older accounts.
//
// Yes and no are equally easy, and both are kept, so it does not come back.
// It never covers the whole page, and it stays away from pages where someone
// is in the middle of something (sign-up, booking, search).
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { OFFERS_TEXT, latestOffersAnswer, saveOffersAnswer } from "@/lib/consent";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

const PAGES = ["/", "/my-bookings", "/profile", "/dashboard"];

export default function OffersPrompt() {
  const say      = useSay();
  const locale   = useLocale();
  const router   = useRouter();
  const here     = PAGES.includes(usePathname());
  const [ask,    setAsk]    = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!here) return;
    let gone = false;
    (async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const answer = session ? await latestOffersAnswer(supabase, session.user.id) : undefined;
      if (!gone) setAsk(answer === null); // null = never asked; not after an error
    })();
    return () => { gone = true; };
  }, [here]);

  async function reply(granted: boolean) {
    setSaving(true);
    setFailed(false);
    const saved = await saveOffersAnswer(createClient(), granted, "prompt", locale);
    setSaving(false);
    if (!saved) { setFailed(true); return; }
    setAsk(false);
    router.refresh(); // the switch in the profile shows the same answer
  }

  if (!here || !ask) return null;

  const button: React.CSSProperties = {
    flex: 1, minHeight: "44px", padding: "0.625rem 1rem", borderRadius: "var(--radius-md)",
    border: "1.5px solid var(--color-primary)", backgroundColor: "var(--color-bg)",
    color: "var(--color-primary-dark)", font: "inherit", fontWeight: 700, cursor: "pointer",
  };

  return (
    <section
      aria-labelledby="offers-prompt-title"
      className="offers-prompt" // its place on the screen is in globals.css
    >
      <h2 id="offers-prompt-title" style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
        {say("Θέλεις νέα και προσφορές;", "Would you like news and offers?")}
      </h2>
      <p style={{ margin: "0.375rem 0 0.875rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say(OFFERS_TEXT.el, OFFERS_TEXT.en)}
      </p>
      <div style={{ display: "flex", gap: "0.625rem" }}>
        <button type="button" disabled={saving} onClick={() => reply(false)} style={button}>{say("Όχι", "No")}</button>
        <button type="button" disabled={saving} onClick={() => reply(true)}  style={button}>{say("Ναι", "Yes")}</button>
      </div>
      {failed && (
        <p role="alert" style={{ margin: "0.625rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger)" }}>
          {say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
        </p>
      )}
    </section>
  );
}
