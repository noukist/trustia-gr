// =============================================================
// components/dashboard/MembershipCard.tsx
// =============================================================
// Dashboard, tab "Συνδρομή": what is special about this member's price.
// A gift from the staff, a kept price, or a price that waits because the
// renewal was late, with one press to ask for it. Shows nothing to
// everybody else. The staff's reason never reaches this page.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { HeartHandshake } from "lucide-react";
import Button from "@/components/ui/Button";
import { askToKeepPrice } from "@/app/actions/deals";
import type { Membership } from "@/lib/member-deals";
import { useSay } from "@/lib/say";

export default function MembershipCard({ membership: m }: { membership: Membership }) {
  const say = useSay();
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const day = (iso: string) => new Date(iso).toLocaleDateString(say("el-GR", "en-GB"), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Athens" });

  const waits = m.canAsk || m.asked;
  const lines: string[] = [];
  if (waits) {
    lines.push(m.asked
      ? say("Το λάβαμε. Θα σου απαντήσουμε εδώ στις ειδοποιήσεις σου.", "We have your message. The answer will come here, in your notifications.")
      : say("Δεν ανανέωσες εγκαίρως και η δική σου τιμή είναι σε παύση. Συμβαίνει. Αν θέλεις να την κρατήσεις, πες το μας με ένα πάτημα.",
            "You did not renew in time, so your own price is on hold. It happens. If you want to keep it, tell us with one press."));
  } else {
    if (m.free) lines.push(m.noEnd
      ? say("Η θέση σου στο Trustia είναι δωρεάν, όσο υπάρχει το Trustia. Δεν χρειάζεται να κάνεις τίποτα.", "Your place on Trustia is free for as long as Trustia runs. There is nothing you need to do.")
      : say(`Η θέση σου στο Trustia είναι δωρεάν έως ${day(m.coveredUntil!)}. Θα σου γράψουμε έναν μήνα πριν.`, `Your place on Trustia is free until ${day(m.coveredUntil!)}. We will write to you a month before.`));
    if (m.percent) lines.push(m.percentUntil
      ? say(`Έχεις έκπτωση ${m.percent}% στη συνδρομή σου έως ${day(m.percentUntil)}.`, `You have ${m.percent}% off your subscription until ${day(m.percentUntil)}.`)
      : say(`Έχεις έκπτωση ${m.percent}% στη συνδρομή σου, όσο υπάρχει το Trustia και ανανεώνεις.`, `You have ${m.percent}% off your subscription for as long as Trustia runs and you renew.`));
    if (m.locked && !m.paused) lines.push(
      say("Είσαι από τους πρώτους που πλήρωσαν. Κρατάς την τιμή σου όσο υπάρχει το Trustia και ανανεώνεις, ακόμα κι αν ανέβουν οι τιμές.",
          "You are one of the first who paid. You keep your price for as long as Trustia runs and you renew, even if prices go up."));
  }
  if (lines.length === 0) return null;

  return (
    <section style={{ display: "flex", gap: "1rem", padding: "1.25rem", borderRadius: "14px", border: "1.5px solid var(--color-accent)", backgroundColor: "var(--color-accent-bg)" }}>
      <HeartHandshake size={28} aria-hidden="true" style={{ flexShrink: 0, color: "var(--color-accent-text)" }} />
      <div style={{ minWidth: 0 }}>
        <h3 style={{ margin: "0 0 0.375rem", fontSize: "1.0625rem", fontWeight: 800, color: "var(--color-text)" }}>
          {waits ? say("Η δική σου τιμή περιμένει", "Your own price is on hold") : say("Ευχαριστούμε. Αυτό είναι δικό σου.", "Thank you. This is yours.")}
        </h3>
        {lines.map((l) => <p key={l} style={{ margin: "0.25rem 0 0", fontSize: "0.9375rem", lineHeight: 1.5, color: "var(--color-text)" }}>{l}</p>)}
        {m.canAsk && (
          <div style={{ marginTop: "0.875rem" }}>
            <Button loading={busy} onClick={() => start(async () => setFailed(!(await askToKeepPrice().catch(() => false))))}>
              {say("Θέλω να κρατήσω την τιμή μου", "I want to keep my price")}
            </Button>
          </div>
        )}
        {failed && <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", color: "var(--color-danger)" }}>{say("Δεν στάλθηκε. Δοκίμασε ξανά.", "Not sent. Please try again.")}</p>}
      </div>
    </section>
  );
}
