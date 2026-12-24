// =============================================================
// components/profile/EmailTrouble.tsx
// =============================================================
// "Our emails do not reach you": shown when the last email that we
// tried to send to this person was refused for good. Without it nobody
// would know, and requests would close unanswered.
// Server Component: each person can read only their own notifications.
// =============================================================

import { MailWarning } from "lucide-react";
import { getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function EmailTrouble({ userId, email }: { userId: string; email: string }) {
  const [supabase, locale] = await Promise.all([createClient(), getLocale()]);
  const { data, error } = await supabase
    .from("notifications").select("email_status").eq("user_id", userId)
    .in("email_status", ["sent", "failed"]).order("created_at", { ascending: false }).limit(1);
  // Only a warning: the page works without it
  if (error) console.error("[email trouble] not read:", error.message);
  if (data?.[0]?.email_status !== "failed") return null;
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  return (
    <div role="alert" style={{
      display: "flex", gap: "0.625rem", marginBottom: "1.25rem", padding: "0.875rem 1rem", borderRadius: "12px",
      backgroundColor: "var(--color-danger-bg)", border: "1px solid var(--color-danger-border)", color: "var(--color-text)", fontSize: "0.9375rem", lineHeight: 1.5,
    }}>
      <MailWarning size={19} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.125rem", color: "var(--color-danger-text)" }} />
      <p style={{ margin: 0, overflowWrap: "anywhere" }}>
        <strong>{say("Τα email μας δεν φτάνουν στο", "Our emails do not reach")} {email}.</strong>{" "}
        {say("Δες εδώ τα νέα σου και άνοιξε τις ειδοποιήσεις στο κινητό.", "Check your news here and switch on the phone notifications.")}{" "}
        <Link href="/contact" style={{ color: "var(--color-primary-text)", fontWeight: 700 }}>{say("Γράψε μας να το φτιάξουμε", "Write to us and we will fix it")}</Link>
      </p>
    </div>
  );
}
