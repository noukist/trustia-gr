// =============================================================
// components/dashboard/ReferralsTab.tsx
// =============================================================
// Professional dashboard tab: referral program.
//
// Shows:
//   - The professional's unique shareable referral link
//     (trustia.gr/register/professional?ref={proSlug})
//   - Copy-to-clipboard button
//   - Stats strip: total referrals, and how many have a public profile
//   - Table of referred professionals with their status
//
// There is no reward: nothing in the code or the database gives one,
// so nothing here may promise one. The columns status and reward_amount
// of `referrals` are never updated, so the state shown is the state of
// the other professional's own profile.
//
// CLIENT COMPONENT — reads referral rows via Supabase client.
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import React, { useState, useEffect } from "react";
import { createClient }  from "@/lib/supabase/client";
import { Copy, Check, Users, TrendingUp } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────
interface ReferralRow {
  id:           string;
  created_at:   string;
  referred: {
    first_name: string;
    last_name:  string;
    category_id: string;
    status:     string;
  } | null;
}

interface ReferralsTabProps {
  proId:   string;
  proSlug: string | null;
}

// ── Status badge ───────────────────────────────────────────────
// The database shows other professionals only while their profile is
// public, so anything else arrives here without a name.
const PUBLIC = { bg: "var(--color-success-bg)", color: "var(--color-success-text)", label: "Στο Trustia", en: "On Trustia" };
const HIDDEN = { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)", label: "Μη δημόσιο προφίλ", en: "Profile not public" };
const isPublic = (r: ReferralRow) => r.referred?.status === "active";

// ── Component ──────────────────────────────────────────────────
export default function ReferralsTab({ proId, proSlug }: ReferralsTabProps) {
  const say = useSay();
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [copied, setCopied]       = useState(false);

  const supabase = createClient();

  // Build the referral link from the professional's slug
  const origin      = typeof window !== "undefined" ? window.location.origin : "https://www.trustia.gr";
  const referralUrl = proSlug
    ? `${origin}/register/professional?ref=${proSlug}`
    : null;

  // ── Fetch referrals ────────────────────────────────────────
  useEffect(() => {
    async function load() {
      setLoading(true);

      const { data } = await supabase
        .from("referrals")
        .select(`
          id, created_at,
          referred:referred_id (
            first_name, last_name, category_id, status
          )
        `)
        .eq("referrer_id", proId)
        .order("created_at", { ascending: false });

      setReferrals((data as ReferralRow[] | null) ?? []);
      setLoading(false);
    }

    load();
  }, [proId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Copy link ──────────────────────────────────────────────
  async function handleCopy() {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: select text in input
    }
  }

  // ── Derived stats ──────────────────────────────────────────
  const total   = referrals.length;
  const active  = referrals.filter(isPublic).length;

  // ── Render ─────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Ensure the referral URL input has good contrast for placeholder + value */}
      <style>{`
        .referral-url-input::placeholder { color: var(--color-text-muted); }
        .referral-url-input:focus       { outline: 2px solid rgba(255,255,255,0.6); outline-offset: 1px; }
      `}</style>

      {/* ── Referral link card ── */}
      <div
        style={{
          backgroundColor: "var(--color-primary-fill)",
          borderRadius:    "14px",
          padding:         "1.75rem",
          color:           "#fff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.625rem" }}>
          <Users size={20} />
          <h3 style={{ margin: 0, fontWeight: 800, fontSize: "1.0625rem" }}>
            {say("Φέρε έναν συνάδελφο", "Bring a colleague")}
          </h3>
        </div>
        <p style={{ margin: "0 0 1.25rem", fontSize: "0.9rem", lineHeight: 1.6 }}>
          {say("Κάλεσε έναν επαγγελματία να εγγραφεί στο Trustia.gr χρησιμοποιώντας τον προσωπικό σου σύνδεσμο.", "Invite a professional to join Trustia.gr with your personal link.")}
        </p>

        {referralUrl ? (
          <div style={{ display: "flex", gap: "0.625rem", alignItems: "stretch" }}>
            <input
              readOnly
              value={referralUrl}
              className="referral-url-input"
              placeholder="trustia.gr/register/professional?ref=…"
              style={{
                flex:            1,
                padding:         "0.6rem 0.875rem",
                borderRadius:    "8px",
                border:          "1.5px solid rgba(255,255,255,0.25)",
                fontSize:        "0.8375rem",
                fontFamily:      "inherit",
                color:           "var(--color-text)",
                backgroundColor: "var(--color-bg-elevated)",
                outline:         "none",
                minWidth:        0,
              }}
            />
            <button
              type="button"
              onClick={handleCopy}
              style={{
                display:         "flex",
                alignItems:      "center",
                gap:             "0.4rem",
                padding:         "0.6rem 1rem",
                backgroundColor: copied ? "var(--color-success-bg)" : "var(--color-bg-elevated)",
                color:           copied ? "var(--color-success-text)" : "var(--color-primary-text)",
                border:          "none",
                borderRadius:    "8px",
                fontFamily:      "inherit",
                fontSize:        "0.875rem",
                fontWeight:      700,
                cursor:          "pointer",
                flexShrink:      0,
                transition:      "background-color 0.15s, color 0.15s",
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? say("Αντιγράφηκε!", "Copied!") : say("Αντιγραφή", "Copy")}
            </button>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: "0.875rem" }}>
            {say("Ολοκλήρωσε το προφίλ σου για να αποκτήσεις σύνδεσμο παραπομπής.", "Complete your profile to get a referral link.")}
          </p>
        )}
      </div>

      {/* ── Stats strip ── */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
          gap:                 "0.875rem",
        }}
      >
        {[
          {
            icon:  <Users size={18} style={{ color: "var(--color-primary-text)" }} />,
            value: total,
            label: say("Συνολικές Παραπομπές", "Total referrals"),
          },
          {
            icon:  <TrendingUp size={18} style={{ color: "var(--color-success-text)" }} />,
            value: active,
            label: say("Με δημόσιο προφίλ", "With a public profile"),
          },
        ].map(({ icon, value, label }) => (
          <div
            key={label}
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px solid var(--color-border)",
              borderRadius:    "14px",
              padding:         "1.125rem 1.25rem",
            }}
          >
            <div style={{ marginBottom: "0.5rem" }}>{icon}</div>
            <p style={{ margin: "0 0 0.2rem", fontWeight: 800, fontSize: "1.625rem", color: "var(--color-text)", lineHeight: 1 }}>
              {value}
            </p>
            <p style={{ margin: 0, fontSize: "0.775rem", color: "var(--color-text-muted)" }}>
              {label}
            </p>
          </div>
        ))}
      </div>

      {/* ── Referrals list ── */}
      <div>
        <h3 style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.875rem" }}>
          {say("Οι Παραπομπές μου", "My referrals")}
        </h3>

        {loading ? (
          <div
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px solid var(--color-border)",
              borderRadius:    "14px",
              padding:         "2.5rem",
              textAlign:       "center",
              color:           "var(--color-text-muted)",
              fontSize:        "0.9rem",
            }}
          >
            {say("Φόρτωση…", "Loading…")}
          </div>
        ) : referrals.length === 0 ? (
          <div
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px dashed var(--color-border)",
              borderRadius:    "14px",
              padding:         "2.5rem",
              textAlign:       "center",
            }}
          >
            <Users size={32} style={{ margin: "0 auto 0.75rem", color: "var(--color-text-muted)", opacity: 0.4 }} />
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.3rem", fontSize: "0.9375rem" }}>
              {say("Δεν υπάρχουν παραπομπές ακόμα", "No referrals yet")}
            </p>
            <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "0.875rem" }}>
              {say("Στείλε τον σύνδεσμό σου σε έναν συνάδελφο που εμπιστεύεσαι.", "Send your link to a colleague you trust.")}
            </p>
          </div>
        ) : (
          <div
            style={{
              backgroundColor: "var(--color-bg-elevated)",
              border:          "1.5px solid var(--color-border)",
              borderRadius:    "14px",
              overflow:        "hidden",
            }}
          >
            {referrals.map((ref, idx) => {
              const badge   = isPublic(ref) ? PUBLIC : HIDDEN;
              const isLast  = idx === referrals.length - 1;
              const refName = ref.referred
                ? `${ref.referred.first_name} ${ref.referred.last_name}`
                : "—";

              return (
                <div
                  key={ref.id}
                  style={{
                    display:      "flex",
                    alignItems:   "center",
                    gap:          "1rem",
                    padding:      "0.875rem 1.25rem",
                    borderBottom: isLast ? "none" : "1px solid var(--color-border)",
                    flexWrap:     "wrap",
                  }}
                >
                  {/* Avatar placeholder */}
                  <div
                    style={{
                      width:           "36px",
                      height:          "36px",
                      borderRadius:    "50%",
                      backgroundColor: "var(--color-primary-bg)",
                      display:         "flex",
                      alignItems:      "center",
                      justifyContent:  "center",
                      fontWeight:      800,
                      fontSize:        "0.8rem",
                      color:           "var(--color-primary-text)",
                      flexShrink:      0,
                    }}
                  >
                    {ref.referred
                      ? `${ref.referred.first_name[0]}${ref.referred.last_name[0]}`.toUpperCase()
                      : "?"}
                  </div>

                  {/* Name + date */}
                  <div style={{ flex: 1, minWidth: "120px" }}>
                    <p style={{ margin: "0 0 0.1rem", fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)" }}>
                      {refName}
                    </p>
                    <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                      {new Date(ref.created_at).toLocaleDateString(say("el-GR", "en-GB"), { timeZone: "Europe/Athens" })}
                    </p>
                  </div>

                  {/* Status badge */}
                  <span
                    style={{
                      padding:         "0.2rem 0.6rem",
                      borderRadius:    "99px",
                      fontSize:        "0.725rem",
                      fontWeight:      700,
                      backgroundColor: badge.bg,
                      color:           badge.color,
                      whiteSpace:      "nowrap",
                    }}
                  >
                    {say(badge.label, badge.en)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── How it works ── */}
      <div
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          border:          "1.5px solid var(--color-border)",
          borderRadius:    "14px",
          padding:         "1.25rem 1.5rem",
        }}
      >
        <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.875rem" }}>
          {say("Πώς λειτουργεί", "How it works")}
        </h3>
        <ol
          style={{
            margin:     0,
            padding:    "0 0 0 1.25rem",
            fontSize:   "0.875rem",
            color:      "var(--color-text-muted)",
            lineHeight: 1.75,
          }}
        >
          <li>{say("Αντίγραψε τον προσωπικό σου σύνδεσμο παραπομπής από πάνω.", "Copy your personal referral link above.")}</li>
          <li>{say("Στείλε τον σε επαγγελματίες που γνωρίζεις.", "Send it to professionals you know.")}</li>
          <li>{say("Όταν εγγραφούν μέσω του συνδέσμου σου, καταχωρείται η παραπομπή.", "When they sign up through your link, the referral is recorded.")}</li>
        </ol>
      </div>

    </div>
  );
}
