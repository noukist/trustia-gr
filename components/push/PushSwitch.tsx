// =============================================================
// components/push/PushSwitch.tsx
// =============================================================
// Phone notifications for the person signed in, on this device. The
// work is in lib/push.ts; here are the words and the buttons.
//
//   <PushSetting />          always there, beside the email setting:
//                            on, off, a test, and why it does not work
//   <PushInvite reason="…">  a friendly question where it helps, e.g.
//                            while waiting for an answer. Gone once it is
//                            on, and for 30 days after "Not now".
//                            Then one quiet line says that they are on
//
// They all look again as soon as one of them changes something.
//
// The words never say "ring": people read a call, or an app to download.
// It is a notification, nothing is downloaded, and on an iPhone the icon
// goes on the Home Screen first (checked at Apple, December 2026).
//
// We never let the phone ask by itself: after one "no" it cannot ask
// again, so the question comes from us first.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { useLocale } from "next-intl";
import PictureSteps from "@/components/help/PictureSteps";
import Button from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { PUSH_CHANGED, type PushState, isInstalled, isPhone, letPushGo, pushOnElsewhere, pushState, pushWasLost, sendTestPush, turnPushOff, turnPushOn } from "@/lib/push";
import { IPHONE_ICON, SILENT_PHONE } from "@/lib/help/iphone-guide";
import { useSay } from "@/lib/say";

const NOT_NOW      = "trustia_push_not_now";
const NOT_NOW_MS   = 30 * 86_400_000;
const muted: React.CSSProperties = { margin: 0, fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" };

/** null until the browser has answered */
function usePush() {
  const say = useSay();
  const [state, setState] = useState<PushState | null>(null);
  const [elsewhere, setElsewhere] = useState(false); // on, on another device of this person
  const [busy,  setBusy]  = useState(false);
  const [note,  setNote]  = useState<{ bad: boolean; text: string } | null>(null);
  const [broken, setBroken] = useState(false); // a test did not get through, even with a new address

  useEffect(() => {
    let open = true;
    const look = async () => {
      const here = await pushState().catch(() => "unsupported" as const);
      // Known before the question appears, so that it does not come and go
      const there = here === "on" ? false : await pushOnElsewhere().catch(() => false);
      if (open) { setElsewhere(there); setState(here); }
    };
    void look();
    // Back from the settings of the phone, or switched on elsewhere on the page
    window.addEventListener("focus", look);
    window.addEventListener(PUSH_CHANGED, look); // renewed or lost by itself
    return () => { open = false; window.removeEventListener("focus", look); window.removeEventListener(PUSH_CHANGED, look); };
  }, []);

  /** One thing at a time, and always a word on how it went */
  async function run(work: () => Promise<string>) {
    setBusy(true);
    setNote(null);
    try {
      const text = await work();
      setNote(text ? { bad: false, text } : null);
    } catch (err) {
      console.error("[push]", err);
      setNote({ bad: true, text: say("Δεν τα καταφέραμε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.", "That did not work. Check your connection and try again.") });
    } finally {
      setBusy(false);
    }
  }

  const turnOn  = () => run(async () => {
    const next = await turnPushOn();
    setState(next);
    return next === "on" ? say("Έτοιμο! Θα σου έρχεται ειδοποίηση μόλις υπάρχει κάτι νέο.", "Done! You will get a notification as soon as there is news.") : "";
  });
  const turnOff = () => run(async () => {
    await turnPushOff();
    setState("off");
    setBroken(false);
    return say("Έκλεισαν σε αυτή τη συσκευή.", "They are off on this device.");
  });
  const test    = () => run(async () => {
    const result = await sendTestPush();
    if (result === "failed") setBroken(true);
    else if (result !== "too_soon") setBroken(false);
    return {
      sent:     say("Στάλθηκε. Θα τη δεις σε λίγα δευτερόλεπτα.", "Sent. You will see it in a few seconds."),
      renewed:  say("Η σύνδεση με τη συσκευή σου είχε χαθεί. Την ανανεώσαμε και στάλθηκε: θα τη δεις σε λίγα δευτερόλεπτα.", "The link to your device had been lost. We renewed it and sent one: you will see it in a few seconds."),
      slow:     say("Αργεί λίγο. Αν δεν έρθει σε δύο λεπτά, δοκίμασε ξανά.", "It is taking a little longer. If it does not come in two minutes, try again."),
      too_soon: say("Μόλις στείλαμε μία. Δοκίμασε ξανά σε μισό λεπτό.", "We just sent one. Try again in half a minute."),
      failed:   "", // said below, and it stays
    }[result];
  });

  return { state, elsewhere, busy, note, broken, turnOn, turnOff, test };
}

function Note({ note }: { note: { bad: boolean; text: string } | null }) {
  // The empty line stays in the page, so that screen readers announce the change
  return <p role="status" style={{ ...muted, color: note?.bad ? "var(--color-danger)" : "var(--color-text)", display: note ? "block" : "none" }}>{note?.text}</p>;
}

/** iPhone: the icon on the Home Screen comes first. Each press with a picture */
function IosSteps() {
  const locale = useLocale();
  return (
    <>
      <PictureSteps steps={IPHONE_ICON} locale={locale} />
      <p style={muted}>{SILENT_PHONE[locale === "en" ? 1 : 0]}</p>
    </>
  );
}

// ── In the settings ──────────────────────────────────────────
export function PushSetting() {
  const say = useSay();
  const { state, elsewhere, busy, note, broken, turnOn, turnOff, test } = usePush();
  // Five steps with pictures are longer than the bookings above them: only on request
  const [showHow, setShowHow] = useState(false);
  // It appears after the page, so a link to it finds nothing to go to yet
  const ready = state !== null;
  useEffect(() => { if (ready && window.location.hash === "#phone-notifications") document.getElementById("phone-notifications")?.scrollIntoView(); }, [ready]);

  if (!state) return null;
  const canSwitch = state === "on" || state === "off";
  const lost = state === "off" && pushWasLost();

  return (
    <section
      id="phone-notifications"
      style={{
        scrollMarginTop: "6rem", padding: "1rem 1.25rem", borderRadius: "var(--corner)", display: "flex", flexDirection: "column", gap: "0.625rem",
        backgroundColor: "var(--color-bg-elevated)",
      }}
    >
      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: canSwitch ? "pointer" : "default" }}>
        <BellRing size={20} aria-hidden="true" style={{ color: "var(--color-primary)", flexShrink: 0 }} />
        <span style={{ flex: 1, fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
          {say("Ειδοποιήσεις σε αυτή τη συσκευή", "Notifications on this device")}
        </span>
        {canSwitch && (
          <input
            type="checkbox" role="switch" checked={state === "on"} disabled={busy}
            onChange={(e) => (e.target.checked ? turnOn() : turnOff())}
            style={{ width: "22px", height: "22px", accentColor: "var(--color-primary)", cursor: "pointer", flexShrink: 0 }}
          />
        )}
      </label>
      {elsewhere && !lost && (
        <p style={{ ...muted, color: "var(--color-text)", fontWeight: 600 }}>
          {state === "ios-install"
            ? say("Οι ειδοποιήσεις σου είναι ήδη ανοιχτές σε άλλη συσκευή ή στο εικονίδιο του Trustia.", "Your notifications are already on, on another device or in the Trustia icon.")
            : say("Οι ειδοποιήσεις σου είναι ήδη ανοιχτές σε άλλη συσκευή.", "Your notifications are already on, on another device.")}
        </p>
      )}
      {state === "ios-install" ? (
        <><p style={muted}>{say("Δεν κατεβάζεις τίποτα. Στο iPhone όμως χρειάζεται πρώτα το εικονίδιο του Trustia στην οθόνη Αφετηρίας (iOS 16.4 ή νεότερο).", "There is nothing to download. An iPhone does need the Trustia icon on the Home Screen first (iOS 16.4 or later).")}</p>
        {showHow ? <IosSteps /> : <div><Button size="sm" variant="outline" onClick={() => setShowHow(true)}>{say("Δείξε μου πώς", "Show me how")}</Button></div>}</>
      ) : (
        <p style={muted}>
          {{
            on:          say("Είναι ανοιχτές. Μαθαίνεις αμέσως τα νέα σου, ακόμα και με κλειστό το Trustia.", "They are on. You hear your news at once, even when Trustia is closed."),
            off:         lost
              ? say("Σταμάτησαν σε αυτή τη συσκευή χωρίς να τις κλείσεις εσύ. Άνοιξέ τις ξανά με ένα πάτημα.", "They stopped on this device without you turning them off. Turn them on again with one press.")
              : say("Άνοιξέ τις για να μαθαίνεις αμέσως τα νέα σου. Δεν κατεβάζεις τίποτα. Είναι δωρεάν, και μόνο για ό,τι σε αφορά.", "Turn them on to hear your news at once. Nothing to download. Free, and only about your own bookings."),
            blocked:     say("Είναι κλειστές από τις ρυθμίσεις της συσκευής. Άνοιξε εκεί τις ειδοποιήσεις για το Trustia ή τον browser σου και γύρνα εδώ.", "They are blocked in the settings of your device. Allow notifications there for Trustia or your browser, then come back."),
            "in-app":    say("Άνοιξε το Trustia στο Safari ή στο Chrome. Μέσα από άλλη εφαρμογή δεν γίνεται.", "Open Trustia in Safari or Chrome. It cannot be done from inside another app."),
            unsupported: say("Αυτός ο browser δεν τις υποστηρίζει. Σε iPhone χρειάζεται iOS 16.4 ή νεότερο.", "This browser does not support them. An iPhone needs iOS 16.4 or later."),
          }[state]}
        </p>
      )}
      {busy && <p role="status" style={muted}>{say("Μισό λεπτό…", "One moment…")}</p>}
      <Note note={note} />
      {broken && !busy && (
        <p role="alert" style={{ ...muted, color: "var(--color-danger)" }}>
          {say("Οι ειδοποιήσεις δεν φτάνουν σε αυτή τη συσκευή. Κλείσε τον διακόπτη και άνοιξέ τον ξανά. Αν δεν αλλάξει κάτι, δες στις ρυθμίσεις της αν επιτρέπονται για το Trustia ή τον browser σου. Τα νέα σου θα τα βρίσκεις πάντα μέσα στο Trustia.",
            "Notifications do not reach this device. Turn the switch off and on again. If that does not help, check in its settings that they are allowed for Trustia or your browser. You will always find your news inside Trustia.")}
        </p>
      )}
      {state === "on" && (
        <div><Button size="sm" variant="outline" disabled={busy} onClick={test}>{say("Στείλε μου μία δοκιμαστική", "Send me a test")}</Button></div>
      )}
    </section>
  );
}

// ── The question ─────────────────────────────────────────────
export function PushInvite({ reason = "news", inApp = false }: {
  /** What the person is waiting for right now */
  reason?: "answer" | "requests" | "reviews" | "news";
  /** For the one in the layout: shown only when opened from the icon, the others only in a browser */
  inApp?:  boolean;
}) {
  const say = useSay();
  const { state, elsewhere, busy, note, turnOn } = usePush();
  const [hidden,  setHidden]  = useState(true);
  const [showHow, setShowHow] = useState(false);

  useEffect(() => {
    // Read after the page is there: the server knows neither
    // An old "Not now" does not count for somebody whose notifications stopped by themselves
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setHidden(isInstalled() !== inApp || (!pushWasLost() && Date.now() - Number(localStorage.getItem(NOT_NOW) ?? 0) < NOT_NOW_MS)); } catch { /* private mode: stays hidden */ }
  }, [inApp]);

  function notNow() {
    try { localStorage.setItem(NOT_NOW, String(Date.now())); } catch { /* asked again next time */ }
    letPushGo();
    setHidden(true);
  }

  // Already on: say so instead of asking. Not in the layout, where it would
  // stand on every page, and not when they stopped here by themselves
  const alsoOn = state !== "on" && elsewhere && !inApp && !pushWasLost();
  if ((state === "on" && (note || !inApp)) || alsoOn) {
    return (
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.25rem 0.75rem", textAlign: "left" }}>
        <p role="status" style={{ ...muted, color: note?.bad ? "var(--color-danger)" : "var(--color-text-muted)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <BellRing size={16} aria-hidden="true" style={{ color: "var(--color-primary)", flexShrink: 0 }} />
          <span>
            {note?.text ?? (!alsoOn
              ? say("Οι ειδοποιήσεις είναι ανοιχτές σε αυτή τη συσκευή.", "Notifications are on for this device.")
              : state === "ios-install"
              ? say("Οι ειδοποιήσεις σου είναι ήδη ανοιχτές σε άλλη συσκευή ή στο εικονίδιο του Trustia.", "Your notifications are already on, on another device or in the Trustia icon.")
              : say("Οι ειδοποιήσεις σου είναι ήδη ανοιχτές σε άλλη συσκευή.", "Your notifications are already on, on another device."))}
          </span>
        </p>
        {alsoOn && state === "off" && <Button size="sm" variant="ghost" loading={busy} onClick={turnOn}>{say("Άνοιξέ τες και εδώ", "Turn them on here too")}</Button>}
        {!inApp && (
          <Link href={`${{ requests: "/dashboard?tab=bookings", reviews: "/dashboard?tab=reviews", answer: "/my-bookings", news: "/my-bookings" }[reason]}#phone-notifications`} style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary-text)", padding: "0.375rem 0" }}>
            {say("Ρυθμίσεις ειδοποιήσεων", "Notification settings")}
          </Link>
        )}
      </div>
    );
  }
  if (hidden || !(state === "off" || state === "ios-install")) return null;

  return (
    <section
      aria-label={say("Ειδοποιήσεις στο κινητό", "Phone notifications")}
      style={{ display: "flex", gap: "0.875rem", padding: "1rem 1.125rem", borderRadius: "14px", backgroundColor: "var(--color-primary-bg)", border: "1.5px solid var(--color-primary-light)", textAlign: "left" }}
    >
      <BellRing size={22} aria-hidden="true" style={{ color: "var(--color-primary)", flexShrink: 0, marginTop: "0.125rem" }} />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "0.625rem" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, lineHeight: 1.35, color: "var(--color-text)" }}>
            {{
              answer:   say("Να σου στείλουμε ειδοποίηση μόλις απαντήσει;", "Want a notification when the answer comes?"),
              requests: say("Να σου έρχεται ειδοποίηση όταν σε ζητάνε;", "Want a notification when a customer asks for you?"),
              // A professional with the phone only: nobody asks for them through the site
              reviews:  say("Να μαθαίνεις αμέσως όταν γράφουν κριτική για σένα;", "Want to hear at once when somebody reviews you?"),
              news:     say("Να μαθαίνεις αμέσως τα νέα σου;", "Want to hear your news right away?"),
            }[reason]}
          </h2>
          <p style={{ ...muted, marginTop: "0.25rem" }}>
            {!isPhone()
              ? say("Έρχεται σε αυτόν τον υπολογιστή, όσο ο browser είναι ανοιχτός. Για το κινητό σου, άνοιξε το Trustia από εκεί. Δεν κατεβάζεις τίποτα.", "It comes to this computer while the browser is open. For your phone, open Trustia there. Nothing to download.")
              : state === "ios-install"
              ? say("Έρχεται στο κινητό σαν μήνυμα, όχι σαν κλήση. Δεν κατεβάζεις τίποτα, αλλά στο iPhone βάζεις πρώτα το εικονίδιο του Trustia στην οθόνη Αφετηρίας. Δωρεάν, χωρίς διαφημίσεις.", "It appears on your phone like a message, not a call. Nothing to download, but on an iPhone you first put the Trustia icon on the Home Screen. Free, no ads.")
              : say("Έρχεται στο κινητό σαν μήνυμα, όχι σαν κλήση. Δεν κατεβάζεις τίποτα. Δωρεάν, χωρίς διαφημίσεις.", "It appears on your phone like a message, not a call. Nothing to download. Free, no ads.")}
          </p>
        </div>
        {showHow && state === "ios-install" && <IosSteps />}
        <Note note={note} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {state === "off"
            ? <Button size="sm" loading={busy} onClick={turnOn}>{say("Ναι, ειδοποίησέ με", "Yes, notify me")}</Button>
            : !showHow && <Button size="sm" onClick={() => setShowHow(true)}>{say("Δείξε μου πώς", "Show me how")}</Button>}
          <Button size="sm" variant="ghost" disabled={busy} onClick={notNow}>{say("Όχι τώρα", "Not now")}</Button>
        </div>
      </div>
    </section>
  );
}
