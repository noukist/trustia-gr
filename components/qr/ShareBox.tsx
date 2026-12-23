// =============================================================
// components/qr/ShareBox.tsx
// =============================================================
// A QR code to show on the spot, plus the same address to send:
//   Send   the phone's own menu (Viber, WhatsApp, SMS…), where it has one
//   Copy   everywhere
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import Button from "@/components/ui/Button";
import { ActionResult } from "@/components/booking/BookingActions";
import { useSay } from "@/lib/say";
import QrCode from "./QrCode";

export default function ShareBox({ url, message, label }: {
  url: string;
  /** Goes before the address when it is sent */
  message: string;
  /** What the code opens, for screen readers */
  label: string;
}) {
  const say = useSay();
  const [canShare, setCanShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  // Known only in the browser, so not during the first drawing
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []);

  async function share() {
    // Closing the menu without choosing is not a mistake
    try { await navigator.share({ text: message, url }); } catch { /* closed */ }
  }
  async function copy() {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(`${message} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { setFailed(true); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.875rem" }}>
      <QrCode url={url} label={label} size="min(220px, 70vw)" />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.625rem" }}>
        {canShare && <Button icon={Share2} onClick={share}>{say("Στείλε το", "Send it")}</Button>}
        <Button variant={canShare ? "outline" : "primary"} icon={copied ? Check : Copy} onClick={copy}>
          {copied ? say("Αντιγράφηκε", "Copied") : say("Αντιγραφή", "Copy")}
        </Button>
      </div>
      {failed && <ActionResult ok={false}>{say("Ο browser δεν άφησε την αντιγραφή. Ο σύνδεσμος:", "The browser did not allow copying. The link:")} <span style={{ overflowWrap: "anywhere" }}>{url}</span></ActionResult>}
    </div>
  );
}
