// =============================================================
// components/dashboard/FirstReviews.tsx
// =============================================================
// "Your first reviews": a new professional asks a few old customers. They
// write the customer's email and tick one sentence, then send the link
// themselves. We never write to that address, and the link opens only for
// the account with that email.
//
// The rules (how many, one email per link, 30 days) are in the database
// (ask_first_review, migration 140); how many is a setting of the admin.
// Hidden once there are enough reviews from bookings and nothing waits.
// =============================================================

"use client";

import { useCallback, useEffect, useState } from "react";
import { Users } from "lucide-react";
import Button from "@/components/ui/Button";
import ShareBox from "@/components/qr/ShareBox";
import { ActionResult } from "@/components/booking/BookingActions";
import { createClient } from "@/lib/supabase/client";
import { FIRST_REVIEW_TICKS } from "@/lib/first-reviews";
import { useSay } from "@/lib/say";

interface First { id: string; code: string; note: string | null; for_email: string | null; used_count: number; expires_at: string }

export default function FirstReviews({ professionalId }: { professionalId: string }) {
  const say = useSay();
  const [links,   setLinks]   = useState<First[] | null>(null);
  const [limit,   setLimit]   = useState(0);
  const [counts,  setCounts]  = useState(true);
  const [email,   setEmail]   = useState("");
  const [note,    setNote]    = useState("");
  const [ticked,  setTicked]  = useState(false);
  const [working, setWorking] = useState("");            // "new", or the id being cancelled
  const [open,    setOpen]    = useState<string | null>(null); // whose link is shown
  const [error,   setError]   = useState("");

  const load = useCallback(async () => {
    const supabase = createClient();
    const [mine, setting, still] = await Promise.all([
      supabase.from("review_invitations").select("id, code, note, for_email, used_count, expires_at")
        .eq("professional_id", professionalId).eq("kind", "first").order("created_at", { ascending: false }),
      supabase.from("platform_settings").select("value").eq("key", "first_review_links").maybeSingle<{ value: number }>(),
      supabase.rpc("first_reviews_count", { p_professional_id: professionalId }),
    ]);
    // Before migration 140 has run this part does not exist yet
    if (mine.error || setting.error || !setting.data) return;
    // One that ended without a review gave its place back
    setLinks((mine.data as First[]).filter((l) => l.used_count > 0 || new Date(l.expires_at).getTime() > Date.now()));
    setLimit(Number(setting.data.value));
    setCounts(still.data !== false);
  }, [professionalId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the list comes from the database
  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setWorking("new"); setError("");
    const { data, error: failed } = await createClient().rpc("ask_first_review", {
      p_email: email, p_note: note, p_yes: ticked ? FIRST_REVIEW_TICKS.professional.id : "",
    });
    setWorking("");
    if (failed) {
      return setError(
        failed.message === "own_email"       ? say("Αυτό είναι το δικό σου email. Γράψε το email του πελάτη.", "This is your own email. Write the customer's email.")
        : failed.message === "bad_email"     ? say("Το email δεν φαίνεται σωστό. Έλεγξέ το.", "The email does not look right. Please check it.")
        : failed.message === "already_asked" ? say("Έχεις ήδη σύνδεσμο για αυτό το email. Είναι στη λίστα.", "You already have a link for this email. It is in the list.")
        : failed.message === "first_limit"   ? say("Έφτασες τον αριθμό των πρώτων κριτικών.", "You have reached the number of first reviews.")
        : say("Δεν δημιουργήθηκε. Δοκίμασε ξανά.", "It was not created. Please try again."));
    }
    setEmail(""); setNote(""); setTicked(false);
    await load();
    setOpen(data as string);
  }

  async function cancel(id: string) {
    setWorking(id); setError("");
    const { error: failed } = await createClient().rpc("cancel_invitation", { p_id: id });
    if (failed) setError(say("Δεν ακυρώθηκε. Δοκίμασε ξανά.", "It was not cancelled. Please try again."));
    else { setOpen(null); await load(); }
    setWorking("");
  }

  if (!links) return null;
  const left = Math.max(0, limit - links.length);
  if (links.length === 0 && (left === 0 || !counts)) return null;

  const field: React.CSSProperties = { padding: "0.625rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "8px", fontSize: "1rem", fontFamily: "inherit", color: "var(--color-text)", backgroundColor: "var(--color-bg-elevated)", width: "100%", boxSizing: "border-box", fontWeight: 400 };
  const name:  React.CSSProperties = { flex: "1 1 220px", display: "flex", flexDirection: "column", gap: "0.375rem", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" };

  return (
    <section aria-labelledby="first-reviews" style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <h3 id="first-reviews" style={{ margin: 0, fontWeight: 700, fontSize: "1.0625rem", color: "var(--color-text)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Users size={18} aria-hidden="true" style={{ color: "var(--color-primary-text)" }} />
          {say("Οι πρώτες σου κριτικές", "Your first reviews")}
        </h3>
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
          {say(`Ζήτησέ τες από πελάτες που είχες πριν το Trustia, έως ${limit}. Φτιάχνεις έναν σύνδεσμο για τον καθένα και τον στέλνεις εσύ.`, `Ask customers you had before Trustia, up to ${limit}. You make one link for each and send it yourself.`)}
        </p>
      </div>

      {left > 0 && counts && (
        <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            <label style={name}>
              {say("Email του πελάτη", "The customer's email")}
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" style={field} />
            </label>
            <label style={name}>
              {say("Όνομα, αν θέλεις (το βλέπεις μόνο εσύ)", "Name, if you like (only you see this)")}
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} style={field} />
            </label>
          </div>
          <p style={{ margin: 0, fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
            {say("Δεν του γράφουμε εμείς. Το email χρειάζεται για να ανοίγει τον σύνδεσμο μόνο εκείνος, και σβήνεται μόλις γράψει ή σε 30 μέρες.", "We do not write to them. The email is there so that only they can open the link, and it is deleted once they write or after 30 days.")}
          </p>
          <label style={{ display: "flex", alignItems: "flex-start", gap: "0.625rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text)", cursor: "pointer" }}>
            <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} style={{ width: "20px", height: "20px", flexShrink: 0, marginTop: "1px" }} />
            <span>{say(FIRST_REVIEW_TICKS.professional.el, FIRST_REVIEW_TICKS.professional.en)}</span>
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
            <Button type="submit" loading={working === "new"} disabled={!ticked || !email.trim()}>{say("Φτιάξε σύνδεσμο", "Create the link")}</Button>
            <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{say(`Μένουν ${left} από ${limit}`, `${left} of ${limit} left`)}</span>
          </div>
        </form>
      )}
      {error && <ActionResult ok={false}>{error}</ActionResult>}

      {links.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.625rem" }}>
          {links.map((link) => {
            const used = link.used_count > 0;
            return (
              <li key={link.id} style={{ border: "1px solid var(--color-border)", borderRadius: "10px", padding: "0.75rem 0.875rem", display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                    <strong style={{ display: "block", fontSize: "0.9375rem", color: "var(--color-text)" }}>{link.note || link.for_email || say("Παλιός πελάτης", "Earlier customer")}</strong>
                    <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                      {used ? say("έγραψε κριτική", "wrote a review") : <>{say("περιμένει", "waiting")}{link.note && link.for_email && ` · ${link.for_email}`}</>}
                    </span>
                  </span>
                  {!used && (
                    <Button size="sm" variant="outline" aria-expanded={open === link.id} onClick={() => setOpen(open === link.id ? null : link.id)}>
                      {open === link.id ? say("Κλείσιμο", "Close") : say("Στείλε τον σύνδεσμο", "Send the link")}
                    </Button>
                  )}
                </div>
                {open === link.id && !used && (
                  <>
                    <ShareBox
                      url={`${window.location.origin}/invite/${link.code}`} label={say("QR για κριτική", "QR for a review")}
                      message={say("Γεια σου! Έφτιαξα προφίλ στο Trustia. Θα με βοηθούσε να γράψεις δυο λόγια για τη δουλειά που σου έκανα, καλά ή κακά. Μπες με το email που σου ξέρω:", "Hi! I made a profile on Trustia. It would help me if you wrote a few words about the job I did for you, good or bad. Use the email I have for you:")}
                    />
                    <Button size="sm" variant="ghost" loading={working === link.id} onClick={() => cancel(link.id)}>{say("Ακύρωση συνδέσμου", "Cancel the link")}</Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
