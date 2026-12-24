// =============================================================
// components/profile/EmailSettings.tsx
// =============================================================
// "Emails I receive": all the email switches of one person together, in the
// customer's profile and in the "My profile" tab of the dashboard.
// Server Component: it reads the current answers, the switches save.
// =============================================================

import { getLocale } from "next-intl/server";
import BookingEmailsSetting from "@/components/profile/BookingEmailsSetting";
import OffersEmailsSetting  from "@/components/profile/OffersEmailsSetting";
import { latestOffersAnswer } from "@/lib/consent";
import { createClient } from "@/lib/supabase/server";

export default async function EmailSettings({ userId, forProfessional = false }: {
  userId:           string;
  forProfessional?: boolean;
}) {
  const supabase = await createClient();
  const [locale, { data: off }, offers] = await Promise.all([
    getLocale(),
    // A row means that this person switched the booking emails off
    supabase.from("email_unsubscribes").select("id").eq("user_id", userId).limit(1),
    latestOffersAnswer(supabase, userId),
  ]);

  return (
    <section style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
        {locale === "en" ? "Emails I receive" : "Email που λαμβάνω"}
      </h2>
      <BookingEmailsSetting initialOn={!off?.length} forProfessional={forProfessional} />
      {/* key: an answer in OffersPrompt refreshes the page, and the switch must follow */}
      <OffersEmailsSetting key={String(offers)} initialOn={offers === true} />
    </section>
  );
}
