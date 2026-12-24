// =============================================================
// app/[locale]/account-deleted/page.tsx
// =============================================================
// Where people land after they delete their account, so that they know
// it worked. Says nothing about anybody: anyone may open it.
// =============================================================

import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import Button from "@/components/ui/Button";

export const metadata: Metadata = { title: "Trustia", robots: { index: false } };

export default async function AccountDeletedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  return (
    <div style={{ maxWidth: "560px", margin: "0 auto", padding: "4rem 1.25rem", textAlign: "center", color: "var(--color-text)", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "clamp(1.5rem, 5vw, 2rem)", fontWeight: 800, lineHeight: 1.2, margin: "0 0 0.75rem" }}>{say("Ο λογαριασμός σου διαγράφηκε", "Your account is deleted")}</h1>
      <p style={{ margin: "0 0 1.5rem", color: "var(--color-text-muted)" }}>
        {say("Τα στοιχεία σου σβήστηκαν. Αν αλλάξεις γνώμη, κάνεις νέο λογαριασμό με το ίδιο email.", "Your details are gone. If you change your mind, you can open a new account with the same email address.")}
      </p>
      <Button href="/">{say("Στην αρχική", "To the home page")}</Button>
    </div>
  );
}
