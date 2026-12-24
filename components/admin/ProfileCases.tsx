// =============================================================
// components/admin/ProfileCases.tsx
// =============================================================
// Admin, tab "Επαγγελματίες": the profiles that wait for a person
// (migrations 155, 156, 158). Shows nothing when none waits. The kinds:
//   quick        hidden for danger by somebody with the right pros.hide
//   objection    a stopped professional told us their side
//   returning / same_phone   a new registration that is not visible yet
//   new_details  a new name or phone; the old one is shown meanwhile
//   many_disagreements   visible; staff may stop new requests meanwhile
// Every row says what we know, what each button does, and nothing more.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { answerObjection, decideDetails, pauseRequests, setProfessionalStatus, type StaffResult } from "@/app/actions/staff";
import BanButton from "@/components/admin/BanButton";
import ConfirmButton from "@/components/admin/ConfirmButton";
import Button from "@/components/ui/Button";
import { STOP_REASONS, isStopReason } from "@/lib/stop-reasons";

export interface ProfileCase {
  id: string; professional_id: string; name: string; slug: string | null; category_id: string; city: string | null;
  kind: "stop" | "returning" | "same_phone" | "new_details" | "many_disagreements";
  reason: string | null; note: string | null; quick: boolean; objection: string | null; created_at: string;
  /** It is the reader's own profile */
  own: boolean;
  /** The other profile, with the same phone or stopped before */
  other_name: string | null; other_slug: string | null;
  details: { was?: "stopped" | "left"; rating?: number; reviews?: number; left_at?: string; why?: string; name?: string; phone?: string; phone_too?: boolean; customers?: number; days?: number; new_accounts?: number; paused?: boolean; phone_only?: boolean };
}

const when = (date: string) => new Date(date).toLocaleDateString("el-GR", { timeZone: "Europe/Athens", day: "numeric", month: "long", year: "numeric" });
const line: React.CSSProperties = { margin: "0 0 0.5rem", lineHeight: 1.55 };
const quote: React.CSSProperties = { ...line, padding: "0.5rem 0.75rem", borderLeft: "3px solid var(--color-border)", borderRadius: "6px", backgroundColor: "var(--color-bg-light)", whiteSpace: "pre-line" };

function title(c: ProfileCase): string {
  if (c.kind === "stop")        return c.objection ? "Μας είπε τη δική του πλευρά" : "Κρύφτηκε για κίνδυνο";
  if (c.kind === "returning")   return "Επιστρέφει";
  if (c.kind === "same_phone")  return "Ίδιο τηλέφωνο με άλλο προφίλ";
  if (c.kind === "many_disagreements") return c.details.paused ? "Πολλές διαφωνίες, δεν δέχεται νέα αιτήματα" : "Πολλές διαφωνίες, δέχεται ακόμα αιτήματα";
  return "Θέλει να αλλάξει στοιχεία";
}

function Facts({ c }: { c: ProfileCase }) {
  const other = c.other_name && (c.other_slug
    ? <a href={`/professional/${c.other_slug}`} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{c.other_name} <ExternalLink size={12} aria-hidden="true" style={{ display: "inline", verticalAlign: "middle" }} /></a>
    : <b>{c.other_name}</b>);
  // Nobody confirms a phone, so it may have been typed by somebody else
  const phoneOnly = c.details.phone_only && " Το τηλέφωνο δεν είναι επιβεβαιωμένο, μπορεί να είναι άλλος άνθρωπος.";
  if (c.kind === "returning") return c.details.was === "left"
    ? <p style={line}>Διέγραψε προφίλ με μέσο όρο <b>{Number(c.details.rating).toLocaleString("el-GR", { maximumFractionDigits: 1 })}</b> από {c.details.reviews} {c.details.reviews === 1 ? "κριτική" : "κριτικές"} ({c.details.left_at && when(c.details.left_at)}) και ξαναγράφτηκε με το ίδιο {c.details.phone_only ? "τηλέφωνο" : "email"}.{phoneOnly} Μπορεί να επιστρέψει, αποφασίζεις αν θα το γράφει το προφίλ.</p>
    : <p style={line}>Έχει ίδιο {c.details.phone_only ? "τηλέφωνο" : "email"} με προφίλ που έχουμε κρύψει: {other}.{phoneOnly}</p>;
  if (c.kind === "same_phone") return <p style={line}>Το τηλέφωνο το έχει ήδη: {other}. Μπορεί να είναι συνεργάτες ή το ίδιο πρόσωπο, μπορεί και ένας από τους δύο να έβαλε ξένο αριθμό.</p>;
  if (c.kind === "many_disagreements") return (
    <>
      <p style={line}>Διαφώνησε με <b>{c.details.customers} διαφορετικούς πελάτες</b> σε {c.details.days} μέρες για το αν έγινε η δουλειά. Όλοι είχαν κλείσει ραντεβού από το Trustia. Δεν χρειάζεται να βρεις ποιος έχει δίκιο, μόνο αν μένει στο site.</p>
      {!!c.details.new_accounts && <p style={line}><b>Πρόσεξε:</b> λογαριασμοί που άνοιξαν τις τελευταίες 30 μέρες: {c.details.new_accounts} από {c.details.customers}. Μπορεί να είναι νέοι πελάτες, μπορεί και κάποιος που θέλει να του κάνει κακό.</p>}
      {c.objection && <p style={quote}>{c.objection}</p>}
    </>
  );
  if (c.kind === "new_details") return (
    <>
      {c.details.name && <p style={line}>Νέο όνομα: <b>{c.details.name}</b>. Το προφίλ έχει κριτικές. Αν το πήρε άλλος άνθρωπος, οι κριτικές δεν είναι δικές του.</p>}
      {c.details.phone_too && <p style={line}>Μαζί άλλαξε και το τηλέφωνο.</p>}
      {c.details.phone && <p style={line}>Νέο τηλέφωνο: <b>{c.details.phone}</b>. Το έχει ήδη: {other}.</p>}
    </>
  );
  return (
    <>
      <p style={line}>Αιτία: <b>{isStopReason(c.reason) ? STOP_REASONS[c.reason].staff : ""}</b>.{c.note && <> Του γράψαμε: {c.note}</>}</p>
      {c.details.why && <p style={quote}>Από όποιον το έκρυψε: {c.details.why}</p>}
      {c.objection && <p style={quote}>{c.objection}</p>}
    </>
  );
}

/** "It stays hidden": the professional reads the answer, and the matter is closed */
function StaysHidden({ id, name }: { id: string; name: string }) {
  const [open,  setOpen]  = useState(false);
  const [text,  setText]  = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy,  startTrans] = useTransition();
  if (!open) return <Button size="sm" variant="outline" aria-label={`Μένει κρυμμένο: ${name}`} onClick={() => setOpen(true)}>Μένει κρυμμένο</Button>;
  return (
    <form
      style={{ flex: "1 1 100%" }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) { setError("Γράψε δυο λόγια πρώτα."); return; }
        setError(null);
        startTrans(async () => {
          const result = await answerObjection(id, text).catch((): StaffResult => ({ ok: false, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
          if (!result.ok) setError(result.message);
        });
      }}
    >
      <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem" }}>
        Γιατί μένει κρυμμένο; Το διαβάζει ο ίδιος, και μετά η υπόθεση κλείνει.
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} disabled={busy} autoFocus
          style={{ display: "block", width: "100%", boxSizing: "border-box", margin: "0.375rem 0 0.625rem", padding: "0.625rem 0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg)", color: "var(--color-text)", font: "inherit", fontWeight: 400, fontSize: "1rem", lineHeight: 1.5, resize: "vertical" }} />
      </label>
      <span style={{ display: "flex", gap: "0.5rem" }}>
        <Button type="submit" size="sm" loading={busy}>Στείλε την απάντηση</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Άκυρο</Button>
      </span>
      {error && <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}
    </form>
  );
}

function Row({ c, mayDecide }: { c: ProfileCase; mayDecide: boolean }) {
  const [wasMember, setWasMember] = useState(true);
  const many   = c.kind === "many_disagreements";
  const paused = many && !!c.details.paused;
  const waits = c.kind === "returning" || c.kind === "same_phone";
  return (
    <li style={{ padding: "1rem 1.25rem", borderTop: "1px solid var(--color-border)", fontSize: "0.9375rem", overflowWrap: "anywhere" }}>
      <p style={{ margin: "0 0 0.375rem", display: "flex", flexWrap: "wrap", gap: "0.25rem 0.625rem", alignItems: "baseline" }}>
        <b>{c.name}</b>
        <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: c.quick ? "var(--color-danger-text)" : "var(--color-primary-text)" }}>{title(c)}</span>
        <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{[c.city, when(c.created_at)].filter(Boolean).join(" · ")}</span>
      </p>
      <Facts c={c} />
      {!mayDecide ? <p style={{ ...line, margin: 0, color: "var(--color-text-muted)" }}>Είναι το δικό σου προφίλ. Πρέπει να το δει κάποιος άλλος.</p> : (
        <>
          {c.kind === "returning" && (
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: "40px", cursor: "pointer", fontSize: "0.875rem" }}>
              <input type="checkbox" checked={wasMember} onChange={(e) => setWasMember(e.target.checked)} style={{ width: "18px", height: "18px", accentColor: "var(--color-primary)" }} />
              Το προφίλ να γράφει «Ήταν μέλος και παλιότερα»
            </label>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "flex-start" }}>
            {c.kind === "new_details" ? (
              <>
                <ConfirmButton variant="primary" label={`Ναι, άλλαξέ το: ${c.name}`} action={() => decideDetails(c.id, true)}>Ναι, άλλαξέ το</ConfirmButton>
                <ConfirmButton label={`Όχι, μένει όπως είναι: ${c.name}`} action={() => decideDetails(c.id, false)}>Όχι, μένει όπως είναι</ConfirmButton>
              </>
            ) : (
              <>
                <ConfirmButton variant="primary" label={`${paused ? "Να δέχεται ξανά αιτήματα" : many ? "Μένει όπως είναι" : "Να φαίνεται στο site"}: ${c.name}`} action={() => setProfessionalStatus(c.professional_id, "active", { wasMember: c.kind === "returning" && wasMember })}>
                  {paused ? "Να δέχεται ξανά αιτήματα" : many ? "Μένει όπως είναι" : waits ? "Ναι, να φαίνεται" : "Να φαίνεται ξανά"}
                </ConfirmButton>
                {many && !paused && <ConfirmButton label={`Σταμάτα τα νέα αιτήματα: ${c.name}`} action={() => pauseRequests(c.id)}>Σταμάτα τα νέα αιτήματα</ConfirmButton>}
                {c.objection && !many ? <StaysHidden id={c.id} name={c.name} /> : <BanButton id={c.professional_id} name={c.name} />}
              </>
            )}
          </div>
        </>
      )}
    </li>
  );
}

export default function ProfileCases({ cases, global }: { cases: ProfileCase[]; global: boolean }) {
  if (!cases.length) return null;
  return (
    <section id="cases" aria-labelledby="cases-title" style={{ marginBottom: "1.5rem", backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-accent)", borderRadius: "16px", overflow: "hidden" }}>
      <div style={{ padding: "1rem 1.25rem" }}>
        <h3 id="cases-title" style={{ margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 800 }}>Περιμένουν μια ματιά ({cases.length})</h3>
        <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>Ό,τι αποφασίσεις, το μαθαίνει και ο ίδιος. Τα πιο επείγοντα είναι πρώτα.</p>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {cases.map((c) => <Row key={`${c.id}-${c.objection !== null}`} c={c} mayDecide={global || !c.own} />)}
      </ul>
    </section>
  );
}
