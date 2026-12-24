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
import { useLocale } from "next-intl";
import { licenceRule, type PublicLicence } from "@/lib/licences";
import { useSay } from "@/lib/say";

interface CheckedTrade { id: string; name: string; licence: PublicLicence | null }

export default function WhatWeChecked({ trades }: { trades: CheckedTrade[] }) {
  const say  = useSay();
  const needed = trades.filter((t) => licenceRule(t.id));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
      {needed.map((t) => <LicenceLine key={t.id} trade={t} named={trades.length > 1} />)}
      <p style={{ margin: 0, fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        {needed.length > 0
          ? say("Δεν ελέγχουμε ταυτότητα, ασφάλιση ή την ποιότητα της δουλειάς. Για αυτήν διάβασε τις κριτικές.",
                "We do not check identity, insurance or the quality of the work. For that, read the reviews.")
          : say("Δεν έχουμε ελέγξει έγγραφα, ταυτότητα ή ασφάλιση για αυτό το προφίλ. Για τη δουλειά διάβασε τις κριτικές.",
                "We have not checked documents, identity or insurance for this profile. For the work, read the reviews.")}
      </p>
    </div>
  );
}

function LicenceLine({ trade, named }: { trade: CheckedTrade; /** Say which trade it is about */ named: boolean }) {
  const say  = useSay();
  const en   = useLocale() === "en";
  const rule = licenceRule(trade.id);
  if (!rule) return null;

  const licence = trade.licence;
  const checked = licence?.status === "verified";
  const Icon    = checked ? BadgeCheck : licence ? FileText : CircleHelp;
  const date    = licence?.checked_at
    ? new Date(licence.checked_at).toLocaleDateString(en ? "en-GB" : "el-GR", { day: "numeric", month: "long", year: "numeric" })
    : "";

  return (
    <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
      <Icon size={22} aria-hidden="true" style={{ flexShrink: 0, color: checked ? "var(--color-primary-text)" : "var(--color-text-muted)" }} />
      <div>
        <p style={{ margin: 0, fontWeight: 700, color: "var(--color-text)" }}>
          {named && `${trade.name}: `}
          {checked
            ? say("Η άδεια ελέγχθηκε", "Licence checked")
            : licence
              ? say("Δήλωσε άδεια, δεν την έχουμε ελέγξει", "Licence declared, not checked by us")
              : say("Δεν υπάρχει δηλωμένη άδεια", "No licence declared")}
        </p>
        <p style={{ margin: "0.2rem 0 0", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
          {!licence && say("Γι' αυτή τη δουλειά χρειάζεται: ", "This work needs: ")}
          {say(rule.el, rule.en)}.{" "}
          {checked
            ? say(`Την ελέγξαμε στις ${date}.`, `We checked it on ${date}.`)
            : say("Ζήτησε να τη δεις πριν ξεκινήσει η δουλειά.", "Ask to see it before the work starts.")}
        </p>
      </div>
    </div>
  );
}
