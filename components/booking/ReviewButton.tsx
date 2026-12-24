// =============================================================
// components/booking/ReviewButton.tsx
// =============================================================
// Client component — "Leave a review" button on a booking, from the
// hour of the appointment on. While the booking is still open, the
// press also notes that the job was done: nobody is asked about it.
//
// Opens WriteReviewModal with:
//   completedBookingId = booking.id  → review type becomes 'verified'
//   existingReview = null            → always a new review from this page
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import { useState }         from "react";
import { changeBooking }    from "@/app/actions/booking";
import { ActionResult, bookingErrorText } from "@/components/booking/BookingActions";
import { Star }             from "lucide-react";
import WriteReviewModal     from "@/components/reviews/WriteReviewModal";

interface ReviewButtonProps {
  /** The booking is still "confirmed": it becomes "completed" first */
  open:            boolean;
  bookingId:       string;
  professionalId:  string;
  professionalName: string;
  customerId:      string;
}

export default function ReviewButton({
  open: bookingOpen,
  bookingId,
  professionalId,
  professionalName,
  customerId,
}: ReviewButtonProps) {
  const say = useSay();
  const [open,    setOpen]    = useState(false);
  const [done,    setDone]    = useState(false);
  const [working, setWorking] = useState(false);
  const [error,   setError]   = useState("");

  async function start() {
    setError("");
    if (bookingOpen) {
      setWorking(true);
      // A lost connection throws instead of answering
      const answer = await changeBooking(bookingId, "happened", null).catch(() => ({ ok: false as const, error: "failed" as const }));
      setWorking(false);
      if (!answer.ok) { setError(bookingErrorText(answer.error, say)); return; }
    }
    setOpen(true);
  }

  if (done) {
    return (
      <span
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          gap:             "0.3rem",
          fontSize:        "0.8rem",
          color:           "var(--color-success-text)",
          fontWeight:      600,
        }}
      >
        <Star size={13} fill="currentColor" />
        {say("Η κριτική σου καταχωρήθηκε", "Your review was saved")}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={working}
        aria-busy={working}
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          gap:             "0.375rem",
          padding:         "0.4rem 0.875rem",
          backgroundColor: "var(--color-primary-bg)",
          color:           "var(--color-primary-text)",
          border:          "1.5px solid var(--color-primary)",
          borderRadius:    "8px",
          fontSize:        "0.8rem",
          fontWeight:      700,
          fontFamily:      "inherit",
          cursor:          "pointer",
          transition:      "background-color 0.15s",
          whiteSpace:      "nowrap",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "var(--color-primary-fill)"; e.currentTarget.style.color = "#fff"; }}
        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "var(--color-primary-bg)"; e.currentTarget.style.color = "var(--color-primary-text)"; }}
      >
        <Star size={13} />
        {working ? say("Ανοίγει…", "Opening…") : say("Γράψε κριτική", "Write a review")}
      </button>
      {error && <ActionResult ok={false}>{error}</ActionResult>}

      {open && (
        <WriteReviewModal
          professionalId={professionalId}
          professionalName={professionalName}
          customerId={customerId}
          existingReview={null}
          completedBookingId={bookingId}
          onClose={() => setOpen(false)}
          onSuccess={() => { setOpen(false); setDone(true); }}
        />
      )}
    </>
  );
}
