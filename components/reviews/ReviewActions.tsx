// =============================================================
// components/reviews/ReviewActions.tsx
// =============================================================
// Client Component: "Leave a review" / "Edit your review" CTA.
//
// The parent Server Component passes auth context so this can
// decide what to render without any client-side fetching:
//
//   customerId === null  → "Log in to review" link
//   customerId + no existingReview  → "Write a review" button
//   customerId + existingReview     → "Edit your review" button
//   takenDown                       → why it was taken down (migration 105)
//
// On modal success: calls router.refresh() to reload the review
// list from the server without a full navigation.
// =============================================================

"use client";

import { useState }           from "react";
import { Link, useRouter }    from "@/i18n/navigation";
import { useSay }             from "@/lib/say";
import { contactFirst }       from "@/lib/review-kinds";
import { createClient }       from "@/lib/supabase/client";
import { useTranslations }    from "next-intl";
import { PenLine, LogIn }     from "lucide-react";
import WriteReviewModal, {
  type ExistingReview,
}                             from "@/components/reviews/WriteReviewModal";

// ── Props ─────────────────────────────────────────────────────

interface ReviewActionsProps {
  professionalId:     string;
  professionalName:   string;
  /** /professional/{slug} — used for login redirect ?next= */
  professionalSlug:   string;
  /** null = not logged in */
  customerId:         string | null;
  existingReview:     ExistingReview | null;
  completedBookingId: string | null;
  /** Invite code from ?invite= URL param — pre-sets modal to invitation type */
  inviteCode?:        string | null;
  /** The invitation is one for old customers: the window shows one line about it (migration 140) */
  firstReview?:       boolean;
  /** Came from "If they came, you can leave a review" */
  openNow?:           boolean;
  /** Why staff took this customer's review down, in words; null = they did not */
  takenDown?:         string | null;
}

// ── Component ─────────────────────────────────────────────────

export default function ReviewActions({
  professionalId,
  professionalName,
  professionalSlug,
  customerId,
  existingReview,
  completedBookingId,
  inviteCode = null,
  firstReview = false,
  openNow = false,
  takenDown = null,
}: ReviewActionsProps) {
  const t      = useTranslations("profile");
  const router = useRouter();
  const say    = useSay();

  // Auto-open when arriving via an invite link or our message (and no review written yet)
  const [modalOpen, setModalOpen] = useState(
    (!!inviteCode || openNow) && !existingReview && !!customerId,
  );

  // A review needs something behind it. The database decides; this asks it before
  // anybody writes for nothing. Asked at the press: the number may have been opened a moment ago
  const [first, setFirst] = useState(false);
  const [asking, setAsking] = useState(false);
  async function start() {
    if (!existingReview && !completedBookingId && !inviteCode) {
      setAsking(true);
      const { data } = await createClient().rpc("i_saw_phone", { p_professional_id: professionalId });
      setAsking(false);
      if (data === false) return setFirst(true);
    }
    setFirst(false);
    setModalOpen(true);
  }

  // After a successful review write / edit — refresh server data
  function handleSuccess() {
    router.refresh();
  }

  // ── Not logged in → login link ────────────────────────────
  if (!customerId) {
    return (
      <a
        href={`/login?next=/professional/${professionalSlug}${inviteCode ? `?invite=${inviteCode}` : ""}`}
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          gap:             "0.375rem",
          padding:         "0.5rem 1.125rem",
          border:          "1.5px solid var(--color-primary)",
          color:           "var(--color-primary-text)",
          borderRadius:    "8px",
          fontWeight:      600,
          fontSize:        "0.875rem",
          textDecoration:  "none",
          transition:      "background-color 0.15s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = "var(--color-primary-bg)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <LogIn size={14} />
        {t("loginToReview")}
      </a>
    );
  }

  // ── Taken down → why, and who to talk to ──────────────────
  if (takenDown) {
    return (
      <p id="my-review" style={{ scrollMarginTop: "96px", margin: 0, padding: "0.75rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-bg-light)", fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)" }}>
        {takenDown}{" "}
        <Link href="/contact" style={{ color: "var(--color-primary-text, var(--color-primary-dark))", fontWeight: 600 }}>{say("Γράψε μας αν διαφωνείς", "Write to us if you disagree")}</Link>
      </p>
    );
  }

  // ── Logged in → open review modal ─────────────────────────
  const label = existingReview ? t("editReview") : t("writeReview");

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={asking}
        aria-busy={asking}
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          gap:             "0.375rem",
          padding:         "0.5rem 1.125rem",
          border:          "1.5px solid var(--color-primary)",
          color:           "var(--color-primary-text)",
          borderRadius:    "8px",
          fontWeight:      600,
          fontSize:        "0.875rem",
          fontFamily:      "inherit",
          cursor:          "pointer",
          backgroundColor: "transparent",
          transition:      "background-color 0.15s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = "var(--color-primary-bg)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <PenLine size={14} />
        {label}
      </button>

      <p role="status" style={{ margin: first ? "0.75rem 0 0" : 0, fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)" }}>{first && contactFirst(say)}</p>

      {modalOpen && (
        <WriteReviewModal
          professionalId={professionalId}
          professionalName={professionalName}
          customerId={customerId}
          existingReview={existingReview}
          completedBookingId={completedBookingId}
          inviteCode={inviteCode}
          firstReview={firstReview}
          onClose={() => setModalOpen(false)}
          onSuccess={handleSuccess}
        />
      )}
    </>
  );
}
