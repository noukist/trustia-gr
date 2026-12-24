// =============================================================
// components/dashboard/ListPlace.tsx
// =============================================================
// Dashboard overview: the four things that move a professional up the
// lists, and which of them they have today. What decides the place is said
// openly (Regulation 2019/1150, article 5); the whole rule is in the help
// article "not-in-search" and in migration 152.
//
// Server Component. Left out when it cannot be read.
// =============================================================

import { Check, Circle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Say } from "@/lib/say";

interface Signs { answers: boolean; reviews: boolean; profile: boolean; customers: boolean }

export default async function ListPlace({ en }: { en: boolean }) {
  const say: Say = (greek, english) => (en ? english : greek);
  const { data, error } = await (await createClient()).rpc("my_list_signs").maybeSingle<Signs>();
  if (error) console.error("[ListPlace]", error.message);
  if (!data) return null;

  const rows: [boolean, string][] = [
    [data.answers,   say("Απαντάς στα αιτήματα μέσα σε 24 ώρες", "You answer requests within 24 hours")],
    [data.reviews,   say("Έχεις κριτική από δουλειά των τελευταίων 90 ημερών", "You have a review for a job of the last 90 days")],
    [data.profile,   say("Το προφίλ σου είναι πλήρες", "Your profile is complete")],
    [data.customers, say("3 πελάτες ήρθαν από το QR ή το link σου αυτόν τον μήνα", "3 customers came from your QR or link this month")],
  ];
  return (
    <section aria-label={say("Η θέση σου στη λίστα", "Your place in the list")} style={{ padding: "1.5rem", border: "1.5px solid var(--color-border)", borderRadius: "14px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)" }}>
      <h3 style={{ margin: "0 0 0.75rem", fontSize: "0.9375rem", fontWeight: 700 }}>{say("Απάντα γρήγορα. Ζήτα κριτική. Ανέβα στη λίστα.", "Answer fast. Ask for a review. Move up the list.")}</h3>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {rows.map(([done, text]) => {
          const Icon = done ? Check : Circle;
          return (
            <li key={text} style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", fontSize: "0.875rem", lineHeight: 1.5 }}>
              <Icon size={16} role="img" aria-label={done ? say("Έγινε", "Done") : say("Όχι ακόμα", "Not yet")} style={{ flexShrink: 0, marginTop: "3px", color: done ? "var(--color-primary-text)" : "var(--color-text-muted)" }} />
              <span>{text}</span>
            </li>
          );
        })}
      </ul>
      <p style={{ margin: "0.875rem 0 0", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say("Τρία φτάνουν. Πρώτα μετράνε οι κριτικές, και καμία θέση δεν πουλιέται.", "Three are enough. Reviews count first, and no place is for sale.")}{" "}
        <Link href="/help/not-in-search" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Πώς βγαίνει η σειρά", "How the order works")}</Link>
      </p>
    </section>
  );
}
