// =============================================================
// components/booking/BookingPhone.tsx
// =============================================================
// On the page of an open booking, for the customer: the phone number that
// the professional sees, and a way to add, change or remove it. Many send
// the request without one, and then nobody can call to ask "which floor?".
//
// Shown only while the booking is open. The database puts the number away
// when it closes (migration 117).
// =============================================================

"use client";

import { useRef, useState, useTransition } from "react";
import { Phone } from "lucide-react";
import Button from "@/components/ui/Button";
import { IconText } from "@/components/ui/ServiceIcons";
import { ActionResult, bookingErrorText } from "@/components/booking/BookingActions";
import { PhoneField, isPhoneOk, phoneError } from "@/components/professional/BookingExtras";
import { setBookingPhone } from "@/app/actions/booking";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { useSay } from "@/lib/say";

export default function BookingPhone({ bookingId, phone }: { bookingId: string; phone: string | null }) {
  const say = useSay();
  const [open,   setOpen]   = useState(false);
  const [value,  setValue]  = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  // The button that was pressed disappears; the keyboard must not lose its place
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, `${open} ${saving}`);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!isPhoneOk(value)) return setResult({ ok: false, text: phoneError(say) });
    setResult(null);
    startSaving(async () => {
      // A lost connection throws instead of answering
      const answer = await setBookingPhone(bookingId, value).catch(() => ({ ok: false as const, error: "failed" as const }));
      if (!answer.ok) return setResult({ ok: false, text: answer.error === "bad_phone" ? phoneError(say) : bookingErrorText(answer.error, say) });
      setOpen(false);
      setResult({ ok: true, text: value.trim()
        ? say("Αποθηκεύτηκε. Ο επαγγελματίας το βλέπει στο ραντεβού.", "Saved. The professional sees it in the booking.")
        : say("Το τηλέφωνο αφαιρέθηκε.", "The phone number was removed.") });
    });
  }

  return (
    <div ref={box} tabIndex={-1} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", outline: "none" }}>
      {open ? (
        <form onSubmit={save} noValidate style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <PhoneField value={value} onChange={(v) => { setValue(v); setResult(null); }} disabled={saving} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Button type="submit" loading={saving} disabled={saving}>{say("Αποθήκευση", "Save")}</Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => { setOpen(false); setResult(null); }}>{say("Άκυρο", "Cancel")}</Button>
          </div>
        </form>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.25rem 0.75rem" }}>
          {phone && <IconText icon={Phone}>{say("Το τηλέφωνό σου:", "Your phone:")} {phone}</IconText>}
          <Button type="button" size="sm" variant="outline" icon={phone ? undefined : Phone}
            onClick={() => { setValue(phone ?? ""); setResult(null); setOpen(true); }}>
            {phone ? say("Άλλαξε τηλέφωνο", "Change phone") : say("Πρόσθεσε τηλέφωνο, για να μπορεί να σε πάρει", "Add your phone, so they can call you")}
          </Button>
        </div>
      )}
      {result && <ActionResult ok={result.ok}>{result.text}</ActionResult>}
    </div>
  );
}
