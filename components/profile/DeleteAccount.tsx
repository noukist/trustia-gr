// =============================================================
// components/profile/DeleteAccount.tsx
// =============================================================
// "Delete my account", at the end of the customer's profile and of the
// tab "Profile" of the dashboard. Closed at first; opened, it says what
// goes and what stays, and the button works only after the box is ticked.
// Keep the two lists in step with delete_my_account(), migration 046.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import Button from "@/components/ui/Button";
import { deleteAccount, type AccountError } from "@/app/actions/account";
import { Link } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { useSay } from "@/lib/say";

export default function DeleteAccount({ forProfessional = false }: { forProfessional?: boolean }) {
  const say = useSay();
  const locale = useLocale();
  const [open,  setOpen]  = useState(false);
  const [sure,  setSure]  = useState(false);
  const [error, setError] = useState<AccountError | null>(null);
  const [busy,  start]    = useTransition();

  function run() {
    setError(null);
    start(async () => {
      const result = await deleteAccount().catch(() => ({ ok: false, error: "failed" }) as const);
      if (!result.ok) return setError(result.error);
      // A full load, so that nothing of the old session stays on the screen
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`${locale === "en" ? "/en" : ""}/account-deleted`);
      await new Promise(() => {}); // keep the button busy until the page changes
    });
  }

  const goes = [
    say("Το όνομα, το τηλέφωνο, το email, οι φωτογραφίες και οι διευθύνσεις σου.", "Your name, phone, email, photos and addresses."),
    ...(forProfessional ? [say("Όλο το επαγγελματικό προφίλ σου: υπηρεσίες, περιοχές, ωράριο, σελίδα επιχείρησης και QR.", "Your whole professional profile: services, areas, hours, business page and QR code.")] : []),
    say("Τα ραντεβού που δεν έγιναν ακόμα ακυρώνονται, και ειδοποιούμε την άλλη πλευρά.", "Appointments still to come are cancelled, and we tell the other side."),
  ];
  const stays = [
    say("Οι κριτικές που έγραψες, χωρίς το όνομά σου.", "The reviews you wrote, without your name."),
    say("Τα παλιά ραντεβού, χωρίς όνομα, διεύθυνση και σημειώσεις.", "Past appointments, without name, address or notes."),
    ...(forProfessional ? [say("Η πόλη όπου δούλευες, χωρίς το όνομά σου.", "The town you worked in, without your name.")] : []),
    ...(forProfessional ? [say("Οι πληρωμές της συνδρομής.", "The payments of the subscription."),
      say("Ένας κωδικός που βγαίνει από το email σου, για 2 χρόνια, ώστε η δωρεάν περίοδος να δίνεται μία φορά.", "A code made from your email, for 2 years, so that the free period is given once.")] : []),
    say("Αν κάποιος ανέφερε ότι κινδύνεψε από σένα: όνομα, τηλέφωνο και email, για 12 μήνες από την αναφορά.", "If somebody reported that you put them in danger: name, phone and email, for 12 months from the report."), // migration 159
    say("Ό,τι μας έγραψες από τη φόρμα επικοινωνίας ή σε αναφορά.", "What you wrote to us through the contact form or in a report."),
  ];
  const list: React.CSSProperties = { margin: "0.25rem 0 0", paddingLeft: "1.25rem", listStyle: "disc", display: "flex", flexDirection: "column", gap: "0.25rem" };

  return (
    <section
      aria-labelledby="delete-account"
      style={{ marginTop: "1.5rem", padding: "1.25rem", border: "1.5px solid var(--color-border)", borderRadius: "14px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", fontSize: "0.9rem", lineHeight: 1.55 }}
    >
      <h2 id="delete-account" style={{ margin: 0, fontSize: "1rem", fontWeight: 700 }}>{say("Διαγραφή λογαριασμού", "Delete my account")}</h2>
      {!open ? (
        <>
          <p style={{ margin: "0.375rem 0 0.75rem", color: "var(--color-text-muted)" }}>
            {say("Σβήνεις τα στοιχεία σου μόνος σου, χωρίς να μας γράψεις.", "Remove your details yourself, without writing to us.")}
          </p>
          <Button size="sm" variant="outline" icon={Trash2} onClick={() => setOpen(true)}>{say("Θέλω να τον διαγράψω", "I want to delete it")}</Button>
        </>
      ) : (
        <>
          <p style={{ margin: "0.75rem 0 0", fontWeight: 700 }}>{say("Σβήνονται:", "Deleted:")}</p>
          <ul style={list}>{goes.map((line) => <li key={line}>{line}</li>)}</ul>
          <p style={{ margin: "0.75rem 0 0", fontWeight: 700 }}>{say("Μένουν:", "Kept:")}</p>
          <ul style={list}>{stays.map((line) => <li key={line}>{line}</li>)}</ul>
          <label style={{ display: "flex", alignItems: "flex-start", gap: "0.625rem", margin: "1rem 0", cursor: "pointer", fontWeight: 600 }}>
            <input type="checkbox" checked={sure} disabled={busy} onChange={(e) => setSure(e.target.checked)} style={{ width: 20, height: 20, flexShrink: 0, accentColor: "var(--color-danger)" }} />
            {say("Καταλαβαίνω ότι δεν γίνεται να επιστρέψει.", "I understand that it cannot be brought back.")}
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
            <Button icon={Trash2} loading={busy} disabled={!sure} onClick={run} style={{ backgroundColor: "var(--color-danger-fill, var(--color-danger))", borderColor: "var(--color-danger-fill, var(--color-danger))" }}>
              {busy ? say("Διαγράφεται…", "Deleting…") : say("Οριστική διαγραφή", "Delete for good")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setOpen(false); setSure(false); setError(null); }}>{say("Άκυρο", "Never mind")}</Button>
          </div>
          {error && (
            <p role="alert" style={{ margin: "0.75rem 0 0", fontWeight: 600, color: "var(--color-danger-text, var(--color-danger))" }}>
              {error === "signed_out" ? say("Η σύνδεσή σου έληξε. Συνδέσου ξανά και δοκίμασε πάλι.", "You were signed out. Sign in and try again.")
                : error === "stopped" ? say("Το προφίλ σου είναι ανενεργό από εμάς. Γράψε μας από την Επικοινωνία και το κάνουμε μαζί.", "We have made your profile inactive. Write to us from the Contact page and we will do it together.")
                : error === "staff" ? say("Ο λογαριασμός ανήκει στην ομάδα του Trustia. Πρώτα πρέπει να βγει από τις ομάδες.", "This account belongs to the Trustia staff. It must leave its groups first.")
                : <>{say("Δεν διαγράφηκε, και δεν άλλαξε τίποτα. Δοκίμασε ξανά ή", "It was not deleted, and nothing changed. Try again or")} <Link href="/contact" style={{ color: "inherit" }}>{say("γράψε μας", "write to us")}</Link>.</>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
