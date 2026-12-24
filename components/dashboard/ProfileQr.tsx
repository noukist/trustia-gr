// =============================================================
// components/dashboard/ProfileQr.tsx
// =============================================================
// The professional's own code: it always opens their profile, so it can
// be printed on cards, on the van, on an invoice.
// =============================================================

"use client";

import { Printer } from "lucide-react";
import Button from "@/components/ui/Button";
import ShareBox from "@/components/qr/ShareBox";
import { useSay } from "@/lib/say";
import { FROM_OWN_LINK } from "@/lib/own-link";

export default function ProfileQr({ slug }: { slug: string }) {
  const say = useSay();
  return (
    <section style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <h2 style={{ margin: 0, fontSize: "1.0625rem", fontWeight: 700, color: "var(--color-text)" }}>{say("Το QR σου", "Your QR code")}</h2>
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
          {say("Όποιος το σκανάρει βλέπει τη δουλειά σου και κλείνει ραντεβού. Δεν λήγει, οπότε τύπωσέ το σε κάρτες.", "Whoever scans it sees your work and can book you. It never expires, so you can print it on cards.")}
        </p>
      </div>
      <ShareBox url={`https://www.trustia.gr/professional/${slug}?${FROM_OWN_LINK}`} label={say("QR για το προφίλ σου", "QR for your profile")} message={say("Δες τη δουλειά μου και κλείσε ραντεβού:", "See my work and book me:")} />
      <div style={{ textAlign: "center" }}><Button href="/dashboard/card" variant="ghost" icon={Printer}>{say("Κάρτες για εκτύπωση", "Cards to print")}</Button></div>
    </section>
  );
}
