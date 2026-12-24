// =============================================================
// components/reviews/WriteReviewModal.tsx
// =============================================================
// Modal dialog for writing or editing a review.
//
// LOGIC
//   • existingReview → pre-fills stars + text, sends UPDATE on submit
//   • no existingReview  → blank form, sends INSERT on submit
//   • completedBookingId → an accepted booking whose time has come: green note
//   • inviteCode → the link for a first review; otherwise the phone number was
//     opened here. The database decides, and refuses the rest (migration 140)
//
// ONE-TAP QUESTIONS (migration 085): only when we know of a job, that is
// for a review from a booking. The database drops the rest anyway.
//
// DB TRIGGER: recalculate_professional_rating() fires after INSERT
// or UPDATE on reviews, so professionals.rating is always fresh.
//
// CLOSES on backdrop click or Escape key.
// On success: calls onSuccess() which triggers router.refresh().
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import LandingObjects from "@/components/three/LandingObjects";
import { useState, useEffect, useRef, useCallback } from "react";
import { X }                  from "lucide-react";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useTranslations }    from "next-intl";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";
import { createClient }       from "@/lib/supabase/client";
import ReviewTrade           from "@/components/reviews/ReviewTrade";
import OneTapQuestions        from "@/components/reviews/OneTapQuestions";
import { FIRST_REVIEW_WORDS } from "@/lib/first-reviews";
import { alreadyWritten, contactFirst, reviewKind, waitAfterDelete } from "@/lib/review-kinds";
import { NO_ANSWERS, type Answers } from "@/lib/review-facts";

// ── Types ─────────────────────────────────────────────────────

export interface ExistingReview {
  id:     string;
  rating: number;
  text:   string | null;
  type:   string;
}

interface WriteReviewModalProps {
  professionalId:    string;
  professionalName:  string;
  /** customers.id of the current user — must be non-null to render */
  customerId:        string;
  existingReview:    ExistingReview | null;
  /** An accepted booking whose time has come: the review becomes 'verified' */
  completedBookingId: string | null;
  /** The code of a first review, for an old customer: one line instead of the four questions (migration 140) */
  inviteCode?: string | null;
  onClose:   () => void;
  onSuccess: () => void;
}

// ── Star picker ───────────────────────────────────────────────

function StarPicker({
  value,
  onChange,
  disabled,
}: {
  value:    number;
  onChange: (v: number) => void;
  disabled: boolean;
}) {
  const say = useSay();
  const [hover, setHover] = useState(0);
  const active = hover || value;

  return (
    <div
      role="radiogroup"
      aria-label={say("Βαθμολογία", "Rating")}
      style={{ display: "flex", gap: "0.375rem" }}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={say(`${star} αστέρι${star > 1 ? "α" : ""}`, `${star} star${star > 1 ? "s" : ""}`)}
          disabled={disabled}
          onClick={() => onChange(star)}
          onMouseEnter={() => setHover(star)}
          onMouseLeave={() => setHover(0)}
          style={{
            background:  "none",
            border:      "none",
            padding:     "0.125rem",
            cursor:      disabled ? "default" : "pointer",
            fontSize:    "min(2rem, 10vw)",
            lineHeight:  1,
            color:       star <= active ? "#F59E0B" : "var(--color-border)",
            transition:  "color 0.1s, transform 0.1s",
            transform:   !disabled && star <= active ? "scale(1.15)" : "scale(1)",
          }}
        >
          ★
        </button>
      ))}
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────

export default function WriteReviewModal({
  professionalId,
  professionalName,
  customerId,
  existingReview,
  completedBookingId,
  inviteCode = null,
  onClose,
  onSuccess,
}: WriteReviewModalProps) {
  const t = useTranslations("profile");
  const say = useSay();

  const [rating, setRating] = useState(existingReview?.rating ?? 0);
  const [text,   setText]   = useState(existingReview?.text ?? "");
  const [status, setStatus] = useState<
    "idle" | "saving" | "success" | "error"
  >("idle");
  const [validationMsg, setValidationMsg] = useState("");
  const knownJob = existingReview ? ["verified", "invitation"].includes(existingReview.type) : !!completedBookingId;
  // A booking says more than an invitation, so then no such line is needed
  const oldCustomer = !!inviteCode && !completedBookingId && !existingReview;
  /** The trade that the form shows; null = we do not know, or they chose not to show it */
  const [trade, setTrade] = useState<string | null>(null);
  // null = the earlier answers are not here (yet): then they are not sent, so nothing is lost
  const [answers, setAnswers] = useState<Answers | null>(existingReview ? null : NO_ANSWERS);
  const existingId = existingReview?.id;
  useEffect(() => {
    if (!existingId || !knownJob) return;
    let open = true;
    createClient().rpc("my_review_answers", { p_review_id: existingId }).maybeSingle<Answers>()
      .then(({ data }) => { if (open && data) setAnswers(data); });
    return () => { open = false; };
  }, [existingId, knownJob]);

  // "Μαρία Π.", null when the account has no name, undefined until we know
  const [myName, setMyName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (existingId) return;
    let open = true;
    createClient().rpc("my_review_name").then(({ data, error }) => { if (open && !error) setMyName((data as string | null) ?? null); });
    return () => { open = false; };
  }, [existingId]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef);

  // ── Close on Escape ───────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ── Prevent body scroll while open ───────────────────────
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  // ── Submit ────────────────────────────────────────────────
  const handleSubmit = useCallback(async () => {
    setValidationMsg("");

    if (rating === 0) {
      setValidationMsg(t("selectStars"));
      return;
    }

    setStatus("saving");
    const supabase = createClient();

    // Resolve invitation_id from the invite code (needed for FK)
    let invitationId: string | null = null;
    if (oldCustomer) {
      const { data: inv } = await supabase
        .rpc("open_invitation", { p_code: inviteCode })
        .maybeSingle<{ id: string }>();
      invitationId = inv?.id ?? null;
    }

    let error: { message: string } | null = null;

    if (existingReview) {
      // ── UPDATE existing review ──────────────────────────
      ({ error } = await supabase
        .from("reviews")
        .update({
          rating,
          ...(knownJob && answers),
          text:       text.trim() || null,
          edited_at:  new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingReview.id));
    } else {
      // ── INSERT new review ───────────────────────────────
      ({ error } = await supabase
        .from("reviews")
        .insert({
          professional_id: professionalId,
          customer_id:     customerId,
          booking_id:      completedBookingId ?? null,
          invitation_id:   invitationId,
          category_id:     trade, // as shown above the stars; empty stays empty (162)
          rating,
          ...(knownJob && answers),
          text:            text.trim() || null,
          type:            completedBookingId ? "verified" : oldCustomer ? "founding" : "phone", // the database sets it, and the weight
          ...(oldCustomer && { declared_text: FIRST_REVIEW_WORDS.customer.id }),
          status:          "active",
        }));

      // The use of the invitation is counted by the database
      // (trg_count_invitation_use, migration 022).
    }

    if (error?.message === "wait_after_delete") {
      setValidationMsg(waitAfterDelete(say));
      setStatus("idle");
    } else if (error?.message === "review_locked") {
      // The window stayed open while the last day passed, or it was changed in another one
      setValidationMsg(say("Η κριτική σου δεν αλλάζει τώρα. Στο προφίλ γράφει από πότε μπορείς.", "Your review cannot be changed now. The profile says from when you can."));
      setStatus("idle");
    } else if (error?.message === "review_too_soon") {
      setValidationMsg(alreadyWritten(say));
      setStatus("idle");
    } else if (error?.message === "need_contact") {
      setValidationMsg(contactFirst(say));
      setStatus("idle");
    } else if (error) {
      console.error("[WriteReviewModal] error:", error.message);
      setStatus("error");
    } else {
      setStatus("success");
      void sendWaitingEmails().catch(() => {}); // the professional is told of a new review
      // Let the stars land, then close and refresh
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1900);
    }
  }, [rating, text, trade, answers, knownJob, existingReview, completedBookingId, inviteCode, professionalId, customerId, oldCustomer, t, say, onSuccess, onClose]);

  // ── Derived UI strings ─────────────────────────────────────
  const title     = existingReview ? t("editReview") : t("writeReview");
  const submitBtn = status === "saving"
    ? t("publishingReview")
    : existingReview ? t("updateReview") : t("publishReview");

  const isVerified = !!completedBookingId;
  const blocked = status === "saving" || status === "success" || rating === 0;

  // ── Render ────────────────────────────────────────────────
  return (
    <>
      {/* ── Backdrop ── */}
      <div
        aria-hidden="true"
        onClick={onClose}
        style={{
          position:        "fixed",
          inset:           0,
          backgroundColor: "rgba(0,0,0,0.45)",
          zIndex:          500,
          backdropFilter:  "blur(2px)",
        }}
      />

      {/* ── Dialog ── */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          position:        "fixed",
          top:             "50%",
          left:            "50%",
          transform:       "translate(-50%, -50%)",
          zIndex:          501,
          width:           "min(480px, 92vw)",
          backgroundColor: "var(--color-bg-elevated)",
          borderRadius:    "20px",
          boxShadow:       "0 24px 64px rgba(0,0,0,0.2)",
          maxHeight:       "94dvh", // on a small phone the window scrolls
          overflowY:       "auto",
          textAlign:       "left", // the button that opens it sits in centred text
        }}
      >
        {/* Header */}
        <div
          style={{
            display:        "flex",
            alignItems:     "center",
            justifyContent: "space-between",
            padding:        "1.25rem 1.5rem",
            borderBottom:   "1px solid var(--color-border)",
          }}
        >
          <div>
            <h2
              style={{
                fontWeight:    700,
                fontSize:      "1.05rem",
                color:         "var(--color-text)",
                margin:        "0 0 0.2rem",
                letterSpacing: "-0.01em",
              }}
            >
              {title}
            </h2>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
              {professionalName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeModal")}
            style={{
              background:   "none",
              border:       "none",
              cursor:       "pointer",
              padding:      "0.375rem",
              borderRadius: "8px",
              color:        "var(--color-text-muted)",
              display:      "flex",
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: "1.5rem" }}>

          {/* Verified / user review badge */}
          <div
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              gap:             "0.375rem",
              padding:         "0.3rem 0.75rem",
              borderRadius:    "99px",
              fontSize:        "0.775rem",
              fontWeight:      600,
              marginBottom:    "1.25rem",
              backgroundColor: isVerified ? "var(--color-success-bg)" : "color-mix(in srgb, var(--color-primary) 10%, transparent)",
              color:           isVerified ? "var(--color-success-text)" : "var(--color-primary-text)",
            }}
          >
            {isVerified ? t("verifiedBadge") : oldCustomer ? reviewKind("founding", say)?.badge : t("userReviewNote")}
          </div>

          {!existingReview && (
            <ReviewTrade professionalId={professionalId} bookingId={completedBookingId} value={trade} onChange={setTrade} disabled={status === "saving" || status === "success"} />
          )}

          {/* Star picker */}
          <div style={{ marginBottom: "1.25rem" }}>
            <label
              style={{
                display:      "block",
                fontWeight:   600,
                fontSize:     "0.875rem",
                color:        "var(--color-text)",
                marginBottom: "0.625rem",
              }}
            >
              {t("selectStars")}
            </label>
            <StarPicker
              value={rating}
              onChange={setRating}
              disabled={status === "saving" || status === "success"}
            />
            {validationMsg && (
              <p style={{ color: "var(--color-danger-text)", fontSize: "0.8rem", margin: "0.5rem 0 0" }}>
                {validationMsg}
              </p>
            )}
          </div>

          {knownJob && answers && (
            <OneTapQuestions value={answers} onChange={setAnswers} disabled={status === "saving" || status === "success"} />
          )}

          {/* Review text */}
          <div style={{ marginBottom: "1.5rem" }}>
            <label
              htmlFor="review-text"
              style={{
                display:      "block",
                fontWeight:   600,
                fontSize:     "0.875rem",
                color:        "var(--color-text)",
                marginBottom: "0.5rem",
              }}
            >
              {t("reviewText")}
            </label>
            <textarea
              id="review-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder={t("reviewTextPlaceholder")}
              disabled={status === "saving" || status === "success"}
              style={{
                width:        "100%",
                padding:      "0.75rem",
                border:       "1.5px solid var(--color-border)",
                borderRadius: "10px",
                fontSize:     "0.9375rem",
                fontFamily:   "inherit",
                lineHeight:   1.6,
                resize:       "vertical",
                outline:      "none",
                color:        "var(--color-text)",
                boxSizing:    "border-box",
              }}
              maxLength={1500}
            />
            <p
              style={{
                textAlign: "right",
                fontSize:  "0.75rem",
                color:     "var(--color-text-muted)",
                margin:    "0.25rem 0 0",
              }}
            >
              {text.length} / 1500
            </p>
          </div>

          {/* Said before sending, not after (migration 106). Older reviews keep the name they have */}
          {!existingReview && myName !== undefined && (
            <p style={{ margin: "0 0 1rem", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
              {myName
                ? <>{say("Δίπλα στην κριτική θα φαίνεται:", "Next to your review people will see:")} <b style={{ color: "var(--color-text)" }}>{myName}</b></>
                : say("Η κριτική θα φαίνεται ως «Ανώνυμος».", "Your review will show as “Anonymous”.")}
            </p>
          )}

          {oldCustomer && (
            <p style={{ margin: "0 0 0.875rem", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
              {say(FIRST_REVIEW_WORDS.customer.el, FIRST_REVIEW_WORDS.customer.en)}
            </p>
          )}

          {/* Submit row */}
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={blocked}
              style={{
                padding:         "0.7rem 1.75rem",
                backgroundColor:
                  blocked
                    ? "var(--color-border)"
                    : "var(--color-primary-fill)",
                color:           "#fff",
                border:          "none",
                borderRadius:    "10px",
                fontWeight:      700,
                fontSize:        "0.9375rem",
                fontFamily:      "inherit",
                cursor:
                  blocked
                    ? "default"
                    : "pointer",
                transition:      "background-color 0.15s",
              }}
            >
              {submitBtn}
            </button>

            {status === "success" && (
              <span role="status" style={{ color: "var(--color-success-text)", fontWeight: 600, fontSize: "0.9rem", display: "inline-flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <LandingObjects name="star" count={rating} size={34} />
                {existingReview ? t("reviewUpdated") : t("reviewPublished")}
              </span>
            )}
            {status === "error" && (
              <span style={{ color: "var(--color-danger-text)", fontWeight: 600, fontSize: "0.9rem" }}>
                {t("reviewError")}
              </span>
            )}
          </div>

        </div>
      </div>
    </>
  );
}
