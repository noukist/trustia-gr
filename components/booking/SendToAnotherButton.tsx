// =============================================================
// components/booking/SendToAnotherButton.tsx
// =============================================================
// One press sends the same request (day, hour, description) to another
// professional, and then opens the page of the new request.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import Button from "@/components/ui/Button";
import { useRouter } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { sendToAnother } from "@/app/actions/booking";
import { ActionResult, bookingErrorText } from "./BookingActions";

export default function SendToAnotherButton({ bookingId, professionalId, name }: {
  bookingId: string; professionalId: string; name: string;
}) {
  const say = useSay();
  const router = useRouter();
  const [working, startWork] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function send() {
    setResult(null);
    startWork(async () => {
      const answer = await sendToAnother(bookingId, professionalId).catch(() => ({ ok: false as const, error: "failed" as const }));
      if (!answer.ok) return setResult({ ok: false, text: bookingErrorText(answer.error, say) });
      setResult({ ok: true, text: say("Στάλθηκε. Ανοίγουμε το νέο αίτημα.", "Sent. Opening the new request.") });
      router.push(`/bookings/${answer.id}`);
    });
  }

  return (
    <>
      <Button size="sm" icon={Send} loading={working} onClick={send} aria-label={say(`Στείλε το ίδιο αίτημα: ${name}`, `Send the same request: ${name}`)}>
        {say("Στείλε το ίδιο αίτημα", "Send the same request")}
      </Button>
      {result && <div style={{ width: "100%" }}><ActionResult ok={result.ok}>{result.text}</ActionResult></div>}
    </>
  );
}
