// =============================================================
// components/dashboard/InviteLinksManager.tsx
// =============================================================
// "Ask for a review", for jobs that were not booked on Trustia, e.g.
// after a phone call. The professional creates a code for ONE customer
// and shows the QR or sends the link. Jobs booked here do not need it:
// their customers are asked by themselves.
//
// The terms (one use, 30 days, 30 a month) are set by the database
// (check_new_invitation, migration 036), not here. The link opens
// /invite/[code].
// =============================================================

"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquareHeart } from "lucide-react";
import Button from "@/components/ui/Button";
import ShareBox from "@/components/qr/ShareBox";
import { ActionResult } from "@/components/booking/BookingActions";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

interface Invite {
  id: string; code: string; note: string | null;
  used_count: number; max_uses: number; expires_at: string | null; created_at: string;
}
const COLUMNS = "id, code, note, used_count, max_uses, expires_at, created_at";

/** Not Math.random(): the code is the only thing that protects the invitation */
function randomCode(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => chars[n % chars.length]).join("");
}

export default function InviteLinksManager({ professionalId }: { professionalId: string }) {
  const say = useSay();
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [note,    setNote]    = useState("");
  const [working, setWorking] = useState("");            // "new", or the id being cancelled
  const [open,    setOpen]    = useState<string | null>(null); // whose QR is shown
  const [error,   setError]   = useState("");

  const load = useCallback(async () => {
    const { data, error: failed } = await createClient()
      .from("review_invitations").select(COLUMNS)
      .eq("professional_id", professionalId).order("created_at", { ascending: false }).limit(50);
    setInvites((data ?? []) as Invite[]);
    if (failed) setError(say("Η λίστα δεν φόρτωσε. Ανανέωσε τη σελίδα.", "The list did not load. Reload the page."));
  }, [professionalId, say]);
  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setWorking("new"); setError("");
    const { data, error: failed } = await createClient()
      .from("review_invitations")
      .insert({ professional_id: professionalId, code: randomCode(), note: note.trim() || null })
      .select(COLUMNS).single<Invite>();
    setWorking("");
    if (failed || !data) {
      return setError(failed?.message === "invite_limit"
        ? say("Έφτασες τις 30 προσκλήσεις για αυτόν τον μήνα.", "You have reached the 30 invitations of this month.")
        : say("Δεν δημιουργήθηκε. Δοκίμασε ξανά.", "It was not created. Please try again."));
    }
    setInvites((list) => [data, ...(list ?? [])]);
    setNote(""); setOpen(data.id);
  }

  async function cancel(id: string) {
    setWorking(id); setError("");
    const { error: failed } = await createClient().rpc("cancel_invitation", { p_id: id });
    if (failed) setError(say("Δεν ακυρώθηκε. Δοκίμασε ξανά.", "It was not cancelled. Please try again."));
    else { setOpen(null); await load(); }
    setWorking("");
  }

  // eslint-disable-next-line react-hooks/purity -- an invitation that ends this very second may show either way
  const now = Date.now();

  return (
    <section style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <h3 style={{ margin: 0, fontWeight: 700, fontSize: "1.0625rem", color: "var(--color-text)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <MessageSquareHeart size={18} aria-hidden="true" style={{ color: "var(--color-primary-text)" }} />
          {say("Τελείωσες μια δουλειά; Ζήτα κριτική", "Finished a job? Ask for a review")}
        </h3>
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
          {say("Για δουλειές που έκλεισαν με τηλέφωνο. Δείξε το QR στον πελάτη ή στείλε του τον σύνδεσμο. Ισχύει για έναν πελάτη και 30 μέρες.", "For jobs agreed by phone. Show the QR to the customer or send them the link. It is for one customer and lasts 30 days.")}
        </p>
      </div>

      <form onSubmit={create} style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", alignItems: "flex-end" }}>
        <label style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: "0.375rem", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
          {say("Για ποιον; (το βλέπεις μόνο εσύ)", "Who is it for? (only you see this)")}
          <input
            value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={say("π.χ. Μαρία, βρύση κουζίνας", "e.g. Maria, kitchen tap")}
            style={{ padding: "0.625rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "8px", fontSize: "1rem", fontFamily: "inherit", color: "var(--color-text)", width: "100%", boxSizing: "border-box", fontWeight: 400 }}
          />
        </label>
        <Button type="submit" loading={working === "new"}>{say("Φτιάξε QR", "Create the QR code")}</Button>
      </form>
      {error && <ActionResult ok={false}>{error}</ActionResult>}

      {invites === null ? (
        <Loader2 size={20} aria-label={say("Φόρτωση", "Loading")} className="ui-btn-spinner" style={{ alignSelf: "center", color: "var(--color-primary-text)" }} />
      ) : invites.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.625rem" }}>
          {invites.map((invite) => {
            const used    = invite.used_count >= invite.max_uses;
            const expired = !used && !!invite.expires_at && new Date(invite.expires_at).getTime() <= now;
            const url     = `${window.location.origin}/invite/${invite.code}`;
            return (
              <li key={invite.id} style={{ border: "1px solid var(--color-border)", borderRadius: "10px", padding: "0.75rem 0.875rem", display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                    <strong style={{ display: "block", fontSize: "0.9375rem", color: "var(--color-text)" }}>{invite.note || say("Πελάτης", "Customer")}</strong>
                    <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                      {new Date(invite.created_at).toLocaleDateString(say("el-GR", "en-GB"), { timeZone: "Europe/Athens" })} ·{" "}
                      {used ? say("έγραψε κριτική", "wrote a review") : expired ? say("έληξε", "ended") : say("περιμένει", "waiting")}
                    </span>
                  </span>
                  {!used && !expired && (
                    <Button size="sm" variant="outline" aria-expanded={open === invite.id} onClick={() => setOpen(open === invite.id ? null : invite.id)}>
                      {open === invite.id ? say("Κλείσιμο", "Close") : say("Δείξε το QR", "Show the QR")}
                    </Button>
                  )}
                </div>
                {open === invite.id && !used && !expired && (
                  <>
                    <ShareBox url={url} label={say("QR για κριτική", "QR for a review")} message={say("Ευχαριστώ για την εμπιστοσύνη! Θα με βοηθούσε πολύ η γνώμη σου, καλή ή κακή:", "Thank you for your trust! Your opinion, good or bad, would help me a lot:")} />
                    <Button size="sm" variant="ghost" loading={working === invite.id} onClick={() => cancel(invite.id)}>{say("Ακύρωση πρόσκλησης", "Cancel the invitation")}</Button>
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
