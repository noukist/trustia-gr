// =============================================================
// lib/consent.ts
// =============================================================
// "News and offers": the text people say yes or no to, and the two
// functions that read and save the answer.
//
// The database keeps every answer with its date and the id of the text
// (table consents, migration 030). The same text is in consent_texts
// there, word for word. To change it, add a new id ("offers-2") in a new
// migration and here; never edit a text that people have already seen.
//
// Works with the browser and with the server Supabase client.
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";

export const OFFERS_TEXT = {
  id: "offers-1",
  el: "Θέλω να λαμβάνω με email νέα και προσφορές από το Trustia.gr. Μπορώ να το αλλάξω όποτε θέλω.",
  en: "I want to receive news and offers from Trustia.gr by email. I can change this at any time.",
} as const;

/** What a professional signs when registering (migration 136). The same rule: a change is a new id */
export const PRO_TERMS_TEXT = {
  id: "pro-terms-1",
  el: "Αποδέχομαι τους Όρους Χρήσης. Για τη δουλειά μου και για όσα γράφω ευθύνομαι εγώ. Το Trustia δεν ευθύνεται για τη δουλειά, ούτε για όσα γράφουν οι χρήστες, όπως οι κριτικές.",
  en: "I accept the Terms of Use. I am responsible for my work and for what I write. Trustia is not responsible for the work, nor for what users write, such as reviews.",
} as const;

/** Where the answer was given (the sign-up form sends its own through signUpWithEmail) */
export type ConsentSource = "register_professional" | "prompt" | "settings";

/** true = yes, false = no, null = never asked, undefined = could not be read */
export async function latestOffersAnswer(supabase: SupabaseClient, userId: string): Promise<boolean | null | undefined> {
  // By user id as well: an admin can read everybody's answers
  const { data, error } = await supabase
    .from("consents").select("granted")
    .eq("user_id", userId).like("text_id", "offers-%")
    .order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error("[consent] not read:", error.message);
    return undefined;
  }
  return data ? (data.granted as boolean) : null;
}

/** Saves that the signed-in professional accepted their terms; false if it was not saved */
export async function acceptProTerms(supabase: SupabaseClient, locale: string): Promise<boolean> {
  const { error } = await supabase.rpc("set_consent", {
    p_text_id: PRO_TERMS_TEXT.id, p_granted: true, p_source: "register_professional", p_locale: locale === "en" ? "en" : "el",
  });
  if (error) console.error("[consent] terms not saved:", error.message);
  return !error;
}

/** Saves the answer of the signed-in person; false if it was not saved */
export async function saveOffersAnswer(supabase: SupabaseClient, granted: boolean, source: ConsentSource, locale: string): Promise<boolean> {
  const { error } = await supabase.rpc("set_consent", {
    p_text_id: OFFERS_TEXT.id, p_granted: granted, p_source: source, p_locale: locale === "en" ? "en" : "el",
  });
  if (error) console.error("[consent] not saved:", error.message);
  return !error;
}
