// =============================================================
// components/admin/ReportsTab.tsx
// =============================================================
// Admin tab: professionals and single reviews flagged by users, and people who
// often disagree with the other side whether a job was done (migration 131).
// Admin can mark each report as reviewed, resolved, or dismissed, and
// take a reported review down (ReviewStanding).
//
// CLIENT COMPONENT — the list updates at once and goes back if the
// database refuses the change.
// =============================================================

"use client";

import React, { useState, useTransition } from "react";
import { setReportStatus } from "@/app/actions/staff";
import { formatter } from "@/lib/format";
import { byUrgency, urgency } from "@/lib/report-order";
import ReviewStanding from "@/components/admin/ReviewStanding";
import { Flag, ExternalLink, CheckCircle, XCircle, Eye } from "lucide-react";
import Link from "next/link";

// ── Types ──────────────────────────────────────────────────────
/** Kept for 12 months after a report of danger, once the account is deleted (159) */
export interface KeptPerson { report_id: string; name: string | null; phone: string | null; email: string | null; until: string }

interface Report {
  id:          string;
  reason:      string;
  details:     string | null;
  status:      "pending" | "reviewed" | "resolved" | "dismissed";
  created_at:  string;
  // joined
  professional_name: string | null;
  professional_slug: string | null;
  /** Only when the report is about a booking */
  booking_date:      string | null;
  booking_customer:  string | null;
  /** Only when the report is about one review */
  review_id?:        string | null;
  review_rating?:    number | null;
  review_text?:      string | null;
  /** Why the review is down, or null while it is on the site */
  review_down?:      string | null;
  /** Left by a visitor, for our answer */
  reporter_email?:   string | null;
  /** Written without an account */
  by_visitor?:       boolean;
  kept?:             KeptPerson | null;
}

interface ReportsTabProps {
  reports: Report[];
}

// ── Reason labels ──────────────────────────────────────────────
const REASON_LABELS: Record<string, string> = {
  danger:        "Κίνδυνος για άνθρωπο",
  identity:      "Χρησιμοποιεί στοιχεία άλλου",
  fake_info:     "Ψεύτικες πληροφορίες",
  inappropriate: "Ακατάλληλο περιεχόμενο",
  scam:          "Απάτη",
  spam:          "Spam",
  other:         "Άλλο",
  customer_danger: "Απειλή ή κίνδυνος από πελάτη",
  customer_abuse:  "Προσβολές από πελάτη",
  customer_fake:   "Ψεύτικο αίτημα πελάτη",
  did_it_happen: "Συχνές διαφωνίες αν έγινε η δουλειά",
  many_reviews:  "Πολλές κριτικές μαζί",
  not_customer:  "Η δουλειά δεν έγινε ποτέ",
  personal_info: "Προσωπικά στοιχεία",
};

// ── Status badge styles ────────────────────────────────────────
const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  pending:   { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)", label: "Εκκρεμεί"     },
  reviewed:  { bg: "var(--color-info-bg)", color: "var(--color-info-text)", label: "Ελέγχθηκε"   },
  resolved:  { bg: "var(--color-success-bg)", color: "var(--color-success-text)", label: "Επιλύθηκε"   },
  dismissed: { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)", label: "Απορρίφθηκε" },
};

// ── Component ──────────────────────────────────────────────────
export default function ReportsTab({ reports: initial }: ReportsTabProps) {
  const [reports, setReports]   = useState<Report[]>(initial);
  const [filter, setFilter]     = useState<"all" | "pending">("pending");
  const [isPending, startTrans] = useTransition();

  const [error, setError]       = useState<string | null>(null);

  // Update a report's status optimistically
  async function updateStatus(id: string, status: Report["status"]) {
    const before = reports.find((r) => r.id === id)?.status;
    setError(null);
    // Optimistic update
    setReports((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r))
    );

    startTrans(async () => {
      const result = await setReportStatus(id, status).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
      if (!result.ok) {
        setError(result.message);
        if (before) setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: before } : r)));
      }
    });
  }

  // A review went down or came back: the same for every report about it.
  // `touched` keeps those in view, so that the way back stays at hand.
  const [touched, setTouched] = useState<string[]>([]);
  function reviewChanged(reviewId: string, down: string | null) {
    setTouched((prev) => [...prev, ...reports.filter((r) => r.review_id === reviewId && r.status === "pending").map((r) => r.id)]);
    setReports((prev) => prev.map((r) => r.review_id !== reviewId ? r
      : { ...r, review_down: down, status: down !== null && r.status === "pending" ? "resolved" : r.status }));
  }

  // The most urgent first, see lib/report-order.ts
  const visible = filter === "pending"
    ? byUrgency(reports.filter((r) => r.status === "pending" || touched.includes(r.id)))
    : byUrgency(reports);

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.25rem" }}>
            Αναφορές Χρηστών
          </h2>
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: 0 }}>
            {((n) => (n === 1 ? "1 αναφορά περιμένει" : `${n} αναφορές περιμένουν`))(reports.filter((r) => r.status === "pending").length)}
          </p>
        </div>

        {/* Filter pills */}
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {(["pending", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              style={{
                padding:         "0.375rem 1rem",
                borderRadius:    "99px",
                fontSize:        "0.85rem",
                fontWeight:      600,
                cursor:          "pointer",
                fontFamily:      "inherit",
                backgroundColor: filter === f ? "var(--color-primary-fill)" : "var(--color-bg-elevated)",
                color:           filter === f ? "#fff" : "var(--color-text)",
                border:          `1.5px solid ${filter === f ? "var(--color-primary)" : "var(--color-border)"}`,
              }}
            >
              {f === "pending" ? "Εκκρεμείς" : "Όλες"}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" style={{ margin: "0 0 1rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}

      {/* Reports list */}
      {visible.length === 0 ? (
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            padding:         "3rem",
            textAlign:       "center",
            color:           "var(--color-text-muted)",
          }}
        >
          <Flag size={32} style={{ margin: "0 auto 0.75rem", opacity: 0.35 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Καμία αναφορά εδώ.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {visible.map((report) => {
            const badge = STATUS_BADGE[report.status] ?? STATUS_BADGE.pending;
            return (
              <div
                key={report.id}
                style={{
                  backgroundColor: "var(--color-bg-elevated)",
                  border:          "1.5px solid var(--color-border)",
                  borderRadius:    "14px",
                  padding:         "1.25rem 1.5rem",
                  display:         "flex",
                  gap:             "1rem",
                  alignItems:      "flex-start",
                  flexWrap:        "wrap",
                }}
              >
                {/* Icon */}
                <div
                  style={{
                    width:           "38px",
                    height:          "38px",
                    borderRadius:    "10px",
                    backgroundColor: "var(--color-danger-bg)",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    flexShrink:      0,
                  }}
                >
                  <Flag size={18} style={{ color: "var(--color-danger-text)" }} />
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: "200px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", flexWrap: "wrap", marginBottom: "0.375rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-text)" }}>
                      {REASON_LABELS[report.reason] ?? report.reason}
                    </span>
                    <span
                      style={{
                        padding:         "0.175rem 0.5rem",
                        borderRadius:    "99px",
                        fontSize:        "0.725rem",
                        fontWeight:      700,
                        backgroundColor: badge.bg,
                        color:           badge.color,
                      }}
                    >
                      {badge.label}
                    </span>
                    {report.status === "pending" && urgency(report.reason) === 0 && (
                      <span style={{ padding: "0.175rem 0.5rem", borderRadius: "99px", fontSize: "0.725rem", fontWeight: 700, backgroundColor: "var(--color-danger-bg)", color: "var(--color-danger-text)" }}>Πρώτα αυτό</span>
                    )}
                  </div>

                  {/* Professional link */}
                  {report.professional_name && (
                    <p style={{ margin: "0 0 0.25rem", fontSize: "0.8375rem", color: "var(--color-text-muted)" }}>
                      Επαγγελματίας:{" "}
                      {report.professional_slug ? (
                        <Link
                          href={`/professional/${report.professional_slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "var(--color-primary-text)", textDecoration: "none", fontWeight: 600 }}
                        >
                          {report.professional_name} <ExternalLink size={11} style={{ display: "inline", verticalAlign: "middle" }} />
                        </Link>
                      ) : (
                        <span style={{ fontWeight: 600 }}>{report.professional_name}</span>
                      )}
                    </p>
                  )}

                  {/* The booking, when the report is about one */}
                  {report.booking_date && (
                    <p style={{ margin: "0 0 0.25rem", fontSize: "0.8375rem", color: "var(--color-text-muted)" }}>
                      Κράτηση: {report.booking_date.split("-").reverse().join("/")}{report.booking_customer && `, πελάτης ${report.booking_customer}`}
                    </p>
                  )}

                  {report.kept && (
                    <p style={{ margin: "0 0 0.25rem", fontSize: "0.8375rem", color: "var(--color-text)", overflowWrap: "anywhere" }}>
                      Ο λογαριασμός διαγράφηκε. Κρατάμε ως {report.kept.until.split("-").reverse().join("/")}:{" "}
                      <strong>{[report.kept.name, report.kept.phone, report.kept.email].filter(Boolean).join(", ")}</strong>.
                      {report.status === "pending" && " Αν η αναφορά δεν ισχύει, πάτα «Απόρριψη» και σβήνονται."}
                    </p>
                  )}

                  {/* The review, when the report is about one */}
                  {report.review_id && (
                    <p style={{ margin: "0 0 0.25rem", fontSize: "0.8375rem", color: "var(--color-text-muted)", overflowWrap: "anywhere" }}>
                      Κριτική, {report.review_rating} στα 5:{" "}
                      <Link
                        href={`/professional/${report.professional_slug}#review-${report.review_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "var(--color-primary-text, var(--color-primary-dark))", fontWeight: 600 }}
                      >
                        {report.review_text ? `«${report.review_text}»` : "χωρίς κείμενο"}
                      </Link>
                    </p>
                  )}

                  {report.review_id && (
                    <ReviewStanding reviewId={report.review_id} down={report.review_down ?? null} reported={report.reason}
                      onChange={(down) => reviewChanged(report.review_id!, down)} />
                  )}

                  {/* Details */}
                  {report.details && (
                    <p
                      style={{
                        margin:          "0.375rem 0 0",
                        fontSize:        "0.8375rem",
                        color:           "var(--color-text-muted)",
                        backgroundColor: "var(--color-bg-light)",
                        borderRadius:    "8px",
                        padding:         "0.5rem 0.75rem",
                        fontStyle:       "italic",
                      }}
                    >
                      {report.details}
                    </p>
                  )}

                  <p style={{ margin: "0.375rem 0 0", fontSize: "0.75rem", color: "var(--color-text-muted)", overflowWrap: "anywhere" }}>
                    {formatter(false).moment(report.created_at)}
                    {report.by_visitor && (report.reporter_email
                      ? <>, από <a href={`mailto:${report.reporter_email}`} style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{report.reporter_email}</a> (χωρίς λογαριασμό)</>
                      : ", από επισκέπτη χωρίς email")}
                  </p>

                  {/* Regulation 2022/2065, article 18 */}
                  {report.reason === "danger" && report.status === "pending" && (
                    <p style={{ margin: "0.5rem 0 0", padding: "0.5rem 0.75rem", borderRadius: "8px", fontSize: "0.8125rem", lineHeight: 1.5, backgroundColor: "var(--color-danger-bg)", color: "var(--color-text)" }}>
                      Αν φαίνεται ότι κινδυνεύει ζωή ή η ασφάλεια κάποιου, πρέπει να το πούμε αμέσως στην αστυνομία (100). Μην ειδοποιήσεις τον επαγγελματία πριν μιλήσεις μαζί τους.
                    </p>
                  )}
                </div>

                {/* Actions */}
                {report.status === "pending" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                    <button
                      type="button"
                      onClick={() => updateStatus(report.id, "reviewed")}
                      disabled={isPending}
                      title="Σημείωσε ότι την είδες"
                      style={{
                        display:         "flex",
                        alignItems:      "center",
                        gap:             "0.35rem",
                        padding:         "0.375rem 0.75rem",
                        border:          "1.5px solid var(--color-info-text)",
                        borderRadius:    "8px",
                        backgroundColor: "transparent",
                        color:           "var(--color-info-text)",
                        fontSize:        "0.8rem",
                        fontWeight:      700,
                        fontFamily:      "inherit",
                        cursor:          "pointer",
                      }}
                    >
                      <Eye size={14} />
                      Έλεγχος
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(report.id, "resolved")}
                      disabled={isPending}
                      title="Σημείωσε ότι λύθηκε"
                      style={{
                        display:         "flex",
                        alignItems:      "center",
                        gap:             "0.35rem",
                        padding:         "0.375rem 0.75rem",
                        border:          "1.5px solid var(--color-success-text)",
                        borderRadius:    "8px",
                        backgroundColor: "transparent",
                        color:           "var(--color-success-text)",
                        fontSize:        "0.8rem",
                        fontWeight:      700,
                        fontFamily:      "inherit",
                        cursor:          "pointer",
                      }}
                    >
                      <CheckCircle size={14} />
                      Επίλυση
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(report.id, "dismissed")}
                      disabled={isPending}
                      title="Η αναφορά δεν ισχύει"
                      style={{
                        display:         "flex",
                        alignItems:      "center",
                        gap:             "0.35rem",
                        padding:         "0.375rem 0.75rem",
                        border:          "1.5px solid var(--color-border)",
                        borderRadius:    "8px",
                        backgroundColor: "transparent",
                        color:           "var(--color-text-muted)",
                        fontSize:        "0.8rem",
                        fontWeight:      700,
                        fontFamily:      "inherit",
                        cursor:          "pointer",
                      }}
                    >
                      <XCircle size={14} />
                      Απόρριψη
                    </button>
                  </div>
                )}

                {/* Already-actioned: show change status dropdown alternative */}
                {report.status !== "pending" && (
                  <button
                    type="button"
                    onClick={() => updateStatus(report.id, "pending")}
                    style={{
                      padding:         "0.375rem 0.75rem",
                      border:          "1.5px solid var(--color-border)",
                      borderRadius:    "8px",
                      backgroundColor: "transparent",
                      color:           "var(--color-text-muted)",
                      fontSize:        "0.775rem",
                      fontWeight:      600,
                      fontFamily:      "inherit",
                      cursor:          "pointer",
                      flexShrink:      0,
                    }}
                  >
                    Επαναφορά
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
