// =============================================================
// components/dashboard/AskForReview.tsx
// =============================================================
// "Ask for a review": one link and one QR code, the same for every customer.
// It opens the profile with the review window. The code itself proves
// nothing: a customer can write after opening the phone number here, or
// once an accepted appointment has passed (migration 140).
// =============================================================

"use client";

import { MessageSquareHeart } from "lucide-react";
import ShareBox from "@/components/qr/ShareBox";
import { useSay } from "@/lib/say";

export default function AskForReview({ slug }: { slug: string }) {
  const say = useSay();
  return (
    <section aria-labelledby="ask-for-review" style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <h3 id="ask-for-review" style={{ margin: 0, fontWeight: 700, fontSize: "1.0625rem", color: "var(--color-text)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <MessageSquareHeart size={18} aria-hidden="true" style={{ color: "var(--color-primary-text)" }} />
          {say("Τελείωσες μια δουλειά; Ζήτα κριτική", "Finished a job? Ask for a review")}
        </h3>
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
          {say("Δείξε το QR στον πελάτη ή στείλε του τον σύνδεσμο. Γράφει όποιος άνοιξε το τηλέφωνό σου στο Trustia ή είχε ραντεβού μαζί σου εδώ.", "Show the QR to the customer or send them the link. Those who opened your phone number on Trustia, or had an appointment with you here, can write.")}
        </p>
      </div>
      <ShareBox url={`https://www.trustia.gr/professional/${slug}?review=1`} label={say("QR για κριτική", "QR for a review")} message={say("Ευχαριστώ για την εμπιστοσύνη! Θα με βοηθούσε πολύ η γνώμη σου, καλή ή κακή:", "Thank you for your trust! Your opinion, good or bad, would help me a lot:")} />
    </section>
  );
}
