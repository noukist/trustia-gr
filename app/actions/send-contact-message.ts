// =============================================================
// app/actions/send-contact-message.ts
// =============================================================
// Server Action: saves a contact form submission to DB.
// Table: contact_messages (migration 020)
// RLS: INSERT open to anon + authenticated
// Limit: 5 messages a day from one address (migration 046)
// =============================================================

"use server";

import { createClient } from "@/lib/supabase/server";

interface ContactInput {
  name:    string;
  email:   string;
  subject: string;
  message: string;
  locale:  string;
}

export async function sendContactMessage(
  input: ContactInput,
): Promise<{ ok: boolean; message?: string }> {
  const { name, email, subject, message, locale } = input;
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);

  // ── Server-side validation ─────────────────────────────────
  if (!name.trim())    return { ok: false, message: say("Γράψε το όνομά σου.", "Write your name.") };
  if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                       return { ok: false, message: say("Έλεγξε το email σου: κάτι λείπει.", "Check your email address: something is missing.") };
  if (!message.trim()) return { ok: false, message: say("Γράψε το μήνυμά σου.", "Write your message.") };

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("contact_messages")
      .insert({
        name:    name.trim(),
        email:   email.trim().toLowerCase(),
        subject: subject.trim(),
        message: message.trim(),
        locale,
      });

    if (error?.message === "too_many")
      return { ok: false, message: say(
        "Μας έχεις ήδη γράψει αρκετές φορές σήμερα, και τα μηνύματά σου έφτασαν. Δοκίμασε ξανά αύριο.",
        "You have already written to us several times today, and your messages arrived. Try again tomorrow.") };
    if (error) throw error;
    return { ok: true };
  } catch (err) {
    console.error("[sendContactMessage] error:", err);
    return { ok: false, message: say("Δεν στάλθηκε. Δοκίμασε ξανά.", "It was not sent. Please try again.") };
  }
}
