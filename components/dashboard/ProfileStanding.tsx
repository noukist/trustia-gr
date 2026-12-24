// =============================================================
// components/dashboard/ProfileStanding.tsx
// =============================================================
// At the top of the dashboard, only when something about the profile
// waits or was stopped: what happened, why, and what the person can do.
// Without it a professional would think that all is well while nobody
// can see the profile. Server Component; the words come from migration 155.
// =============================================================

import { EyeOff, Hourglass } from "lucide-react";
import { getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ObjectionForm from "@/components/dashboard/ObjectionForm";
import { createClient } from "@/lib/supabase/server";
import { STOP_REASONS, isStopReason } from "@/lib/stop-reasons";
import type { Say } from "@/lib/say";

interface Case {
  kind: "stop" | "returning" | "same_phone" | "new_details" | "many_disagreements";
  reason: string | null; note: string | null; objection: string | null; answer: string | null;
  new_name: string | null; new_phone: string | null;
}

function Box({ stopped, title, children }: { stopped: boolean; title: string; children: React.ReactNode }) {
  const Icon = stopped ? EyeOff : Hourglass;
  return (
    <section role={stopped ? "alert" : "status"} style={{
      display: "flex", gap: "0.75rem", marginBottom: "1.25rem", padding: "1rem 1.125rem", borderRadius: "12px", lineHeight: 1.6, fontSize: "0.9375rem", color: "var(--color-text)",
      backgroundColor: stopped ? "var(--color-danger-bg)" : "var(--color-accent-bg)", border: `1px solid ${stopped ? "var(--color-danger-border)" : "var(--color-accent)"}`,
    }}>
      <Icon size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.2rem", color: stopped ? "var(--color-danger-text)" : "var(--color-text)" }} />
      <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        <h3 style={{ margin: "0 0 0.25rem", fontSize: "1rem", fontWeight: 700 }}>{title}</h3>
        {children}
      </div>
    </section>
  );
}
const line: React.CSSProperties = { margin: "0 0 0.5rem" };

export default async function ProfileStanding() {
  const [supabase, locale] = await Promise.all([createClient(), getLocale()]);
  const say: Say = (greek, english) => (locale === "en" ? english : greek);
  const { data, error } = await supabase.rpc("my_profile_cases");
  // The rest of the dashboard works without it
  if (error) { console.error("[profile standing] not read:", error.message); return null; }

  return ((data ?? []) as Case[]).map((c) => {
    if (c.kind === "stop") return (
      <Box key="stop" stopped title={say("Το προφίλ σου δεν φαίνεται στο Trustia", "Your profile is not visible on Trustia")}>
        <p style={line}>
          <strong>{say("Η αιτία:", "The reason:")}</strong> {isStopReason(c.reason) ? STOP_REASONS[c.reason].person(say) : ""}.{c.note && <> {c.note}</>}
        </p>
        {c.answer ? (
          <>
            <p style={line}>{say("Διαβάσαμε όσα μας έγραψες. Το προφίλ μένει κρυμμένο.", "We read what you wrote. The profile stays hidden.")}</p>
            <p style={{ ...line, whiteSpace: "pre-line" }}><strong>{say("Η απάντησή μας:", "Our answer:")}</strong> {c.answer}</p>
          </>
        ) : c.objection ? (
          <p style={line}>{say("Λάβαμε όσα μας έγραψες. Θα τα διαβάσει άνθρωπος και θα σου απαντήσουμε.", "We got what you wrote. A person will read it and we will answer you.")}</p>
        ) : (
          <ObjectionForm />
        )}
        <p style={{ margin: 0, fontSize: "0.875rem" }}>
          {say("Ο λογαριασμός σου και οι κριτικές σου υπάρχουν ακόμα.", "Your account and your reviews are still here.")}{" "}
          <Link href="/terms" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Όροι χρήσης", "Terms of use")}</Link>
        </p>
      </Box>
    );
    // The profile stays visible: only new requests wait (migration 158)
    if (c.kind === "many_disagreements") return (
      <Box key="paused" stopped={false} title={say("Τα νέα αιτήματα σταμάτησαν για λίγο", "New requests are paused for now")}>
        <p style={line}>{say("Πολλοί πελάτες μέσα σε λίγες μέρες είπαν το αντίθετο από εσένα για το αν έγινε η δουλειά. Δεν κρίνουμε ποιος έχει δίκιο. Θέλουμε όμως να το δει άνθρωπος πριν έρθουν νέα αιτήματα.", "Many customers in a few days said the opposite of you about whether the job was done. We do not judge who is right, but a person should look before new requests come.")}</p>
        <p style={line}>{say("Το προφίλ σου φαίνεται και τα κλεισμένα ραντεβού ισχύουν.", "Your profile is visible and your booked appointments stand.")}</p>
        {c.objection ? <p style={{ margin: 0 }}>{say("Λάβαμε όσα μας έγραψες. Θα τα διαβάσει άνθρωπος.", "We got what you wrote. A person will read it.")}</p> : <ObjectionForm />}
      </Box>
    );
    if (c.kind === "new_details") return (
      <Box key="details" stopped={false} title={say("Η αλλαγή σου περιμένει μια ματιά", "Your change waits for a quick look")}>
        {c.new_name && <p style={line}><strong>{say("Νέο όνομα:", "New name:")}</strong> {c.new_name}. {say("Το προφίλ έχει κριτικές, και οι κριτικές ανήκουν σε έναν άνθρωπο. Γι' αυτό το κοιτάμε πρώτα.", "The profile has reviews, and reviews belong to one person. So we look at it first.")}</p>}
        {c.new_phone && <p style={line}><strong>{say("Νέο τηλέφωνο:", "New phone:")}</strong> {c.new_phone}. {say("Το έχει ήδη άλλο προφίλ. Κοιτάμε πρώτα ποιου είναι.", "Another profile already has it. We first look at whose it is.")}</p>}
        <p style={{ margin: 0 }}>{say("Μέχρι τότε φαίνονται τα παλιά στοιχεία. Θα σου γράψουμε.", "Until then the old details are shown. We will write to you.")}</p>
      </Box>
    );
    return (
      <Box key="wait" stopped={false} title={say("Το προφίλ σου περιμένει μια ματιά", "Your profile waits for a quick look")}>
        <p style={line}>
          {c.kind === "same_phone"
            ? say("Το τηλέφωνο που έβαλες υπάρχει ήδη σε άλλο προφίλ. Κοιτάμε πρώτα ποιου είναι.", "The phone number you gave is already on another profile. We first look at whose it is.")
            : say("Φαίνεται ότι είχες προφίλ και παλιότερα. Μπορείς να επιστρέψεις, απλώς το βλέπει πρώτα άνθρωπος.", "It looks as if you had a profile before. You can come back, a person just looks at it first.")}
        </p>
        <p style={{ margin: 0 }}>
          {say("Μέχρι τότε δεν φαίνεται στο site. Θα σου γράψουμε μόλις φανεί, και στο μεταξύ μπορείς να το συμπληρώσεις.", "Until then it is not on the site. We will write to you when it is, and meanwhile you can complete it.")}{" "}
          <Link href="/contact" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{say("Θέλεις να μας πεις κάτι;", "Want to tell us something?")}</Link>
        </p>
      </Box>
    );
  });
}
