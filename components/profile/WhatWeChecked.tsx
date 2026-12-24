// =============================================================
// components/profile/WhatWeChecked.tsx
// =============================================================
// On the public profile: what Trustia has checked about this person and
// what it has not. A customer must never read more into a profile than
// was really done, so "declared" and "checked" are said differently, and
// what is never checked is said too.
//
// The number of the licence is not shown and not loaded: the database
// function public_licences() gives only the status and the date.
//
// With several trades: a line for each one that needs a licence.
// =============================================================

import { BadgeCheck, CircleHelp, FileText } from "lucide-react";
import { licenceRule, type PublicLicence } from "@/lib/licences";
import { useSay } from "@/lib/say";
import { useFormat } from "@/lib/format";

interface CheckedTrade { id: string; name: string; licence: PublicLicence | null }

export default function WhatWeChecked({ trades }: { trades: CheckedTrade[] }) {
  const say  = useSay();
  const needed = trades.filter((t) => licenceRule(t.id));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
      {needed.map((t) => <LicenceLine key={t.id} trade={t} named={trades.length > 1} />)}
      <p style={{ margin: 0, fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        {/* Beside a licence we did look at, "we check nothing" would not be true */}
        {!needed.some((t) => t.licence?.status === "verified") && say("Ο καθένας γράφεται με ένα email. Δεν ελέγχουμε ποιος είναι ούτε τι ξέρει να κάνει. ",
                         "Anybody can sign up with an email. We do not check who they are or what they can do. ")}
        {say("Διάβασε τις κριτικές.", "Read the reviews.")}
      </p>
    </div>
  );
}

function LicenceLine({ trade, named }: { trade: CheckedTrade; /** Say which trade it is about */ named: boolean }) {
  const say  = useSay();
  const fmt  = useFormat();
  const rule = licenceRule(trade.id);
  if (!rule) return null;

  const licence = trade.licence;
  const checked = licence?.status === "verified";
  const Icon    = checked ? BadgeCheck : licence ? FileText : CircleHelp;
  const date    = licence?.checked_at
    ? fmt.long(licence.checked_at)
    : "";

  return (
    <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
      <Icon size={22} aria-hidden="true" style={{ flexShrink: 0, color: checked ? "var(--color-primary-text)" : "var(--color-text-muted)" }} />
      <div>
        <p style={{ margin: 0, fontWeight: 700, color: "var(--color-text)" }}>
          {named && `${trade.name}: `}
          {checked
            ? say("Επιβεβαιώσαμε ότι έχει άδεια", "We confirmed that there is a licence")
            : licence
              ? say("Δήλωσε άδεια, δεν την έχουμε ελέγξει", "Licence declared, not checked by us")
              : say("Δεν υπάρχει δηλωμένη άδεια", "No licence declared")}
        </p>
        <p style={{ margin: "0.2rem 0 0", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
          {!licence && say("Γι' αυτή τη δουλειά χρειάζεται: ", "This work needs: ")}
          {say(rule.el, rule.en)}.{" "}
          {checked
            ? say(`Το είδαμε στις ${date}. Δεν ελέγξαμε τίποτα άλλο.`, `We looked at it on ${date}. We checked nothing else.`)
            : say("Ζήτησε να τη δεις πριν ξεκινήσει η δουλειά.", "Ask to see it before the work starts.")}
        </p>
      </div>
    </div>
  );
}
