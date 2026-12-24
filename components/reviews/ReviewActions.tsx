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
//   customerId + existingReview     → "Edit your review" button for a month,
//                                     then "Write a new review" (migration 141)
//   takenDown                       → why it was taken down (migration 105)
//
// On modal success: calls router.refresh() to reload the review
// list from the server without a full navigation.
// =============================================================

"use client";

import { useState }           from "react";
import { Link, useRouter }    from "@/i18n/navigation";
import { useSay }             from "@/lib/say";
import { formatter } from "@/lib/format";
import { contactAgain, contactFirst, waitAfterDelete } from "@/lib/review-kinds";
import { createClient }       from "@/lib/supabase/client";
import { useLocale, useTranslations } from "next-intl";
import { PenLine, LogIn }     from "lucide-react";
import DeleteReview           from "@/components/reviews/DeleteReview";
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
  /** The code of a first review, from ?invite=: the one link that is enough by itself (migration 140) */
  inviteCode?:        string | null;
  /** They opened the phone number here */
  sawPhone?:          boolean;
  /** Came to write one: from our message, a QR code or a link */
  openNow?:           boolean;
  /** Why staff took this customer's review down, in words; null = they did not */
  takenDown?:         string | null;
  /** Until when they may correct their latest review; null = no longer (migration 140) */
  until?:             string | null;
  /** They deleted one: from when a new one */
  wait?:              string | null;
}

// ── Component ─────────────────────────────────────────────────

export default function ReviewActions({
  professionalId,
  professionalName,
  professionalSlug,
  customerId,
  existingReview: latest,
  completedBookingId,
  inviteCode: invite = null,
  sawPhone = false,
  openNow = false,
  takenDown = null,
  until = null,
  wait = null,
}: ReviewActionsProps) {
  const t      = useTranslations("profile");
  const router = useRouter();
  const say    = useSay();
  const locale = useLocale();
  const day    = until ? formatter(locale === "en").long(until) : undefined;

  // After a month the latest review stays as it is, and the next one is a new one.
  // The link for a first review is only for somebody who has written nothing
  const existingReview = until ? latest : null;
  const inviteCode     = latest ? null : invite;

  // One of the three things that let somebody write, or the link for a first review
  const ready = !!completedBookingId || !!inviteCode || sawPhone;
  const came  = (!!inviteCode || openNow) && !existingReview && !wait && !!customerId;

  // Whoever came to write finds the window open, or what to do first
  const [modalOpen, setModalOpen] = useState(
    came && ready,
  );

  // A review needs something behind it. The database decides; this asks it before
  // anybody writes for nothing. Asked at the press: the number may have been opened a moment ago
  const [first, setFirst] = useState(came && !ready);
  const [asking, setAsking] = useState(false);
  async function start() {
    if (!existingReview && !ready) {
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

  // ── Deleted a while ago → from when a new one ─────────────
  if (!existingReview && wait) {
    return <p role="status" style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>{waitAfterDelete(say, formatter(locale === "en").long(wait))}</p>;
  }

  // ── Logged in → open review modal ─────────────────────────
  const label = existingReview ? t("editReview") : latest ? say("Γράψε νέα κριτική", "Write a new review") : t("writeReview");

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

      <p role="status" style={{ margin: first ? "0.75rem 0 0" : 0, fontSize: "0.875rem", lineHeight: 1.6, color: "var(--color-text)" }}>{first && (latest ? contactAgain(say) : contactFirst(say))}</p>

      {existingReview && day && (
        <>
          <p style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{say(`Τη διορθώνεις μέχρι ${day}.`, `You can correct it until ${day}.`)}</p>
          <DeleteReview reviewId={existingReview.id} until={day} />
        </>
      )}

      {/* The days for corrections have passed: it stays, or goes */}
      {latest && !existingReview && (
        <>
          <p style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{say("Η προηγούμενη κριτική σου δεν αλλάζει πια.", "Your earlier review can no longer be changed.")}</p>
          <DeleteReview reviewId={latest.id} until={null} />
        </>
      )}

      {modalOpen && (
        <WriteReviewModal
          professionalId={professionalId}
          professionalName={professionalName}
          customerId={customerId}
          existingReview={existingReview}
          completedBookingId={completedBookingId}
          inviteCode={inviteCode}
          onClose={() => setModalOpen(false)}
          onSuccess={handleSuccess}
        />
      )}
    </>
  );
}
