// =============================================================
// components/professional/ReportButton.tsx
// =============================================================
// Client wrapper that renders the "Report" flag button and
// conditionally mounts <ReportModal> when clicked.
//
// If the user is not logged in (userId === null), the button
// is hidden — anonymous users cannot submit reports per RLS.
// =============================================================

"use client";

import { useState }   from "react";
import { Flag }       from "lucide-react";
import { useTranslations } from "next-intl";
import ReportModal    from "@/components/professional/ReportModal";

interface ReportButtonProps {
  professionalId:   string;
  professionalName: string;
  /** auth.users.id — null means not logged in → button hidden */
  userId:           string | null;
  /** Under one review: a small text button, and the report is about that review */
  reviewId?:        string;
}

export default function ReportButton({
  professionalId,
  professionalName,
  userId,
  reviewId,
}: ReportButtonProps) {
  const t = useTranslations("report");
  const [open, setOpen] = useState(false);

  // Don't render anything for anonymous visitors
  if (!userId) return null;

  return (
    <>
      {reviewId ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            display: "inline-flex", alignItems: "center", gap: "0.375rem", minHeight: "36px", padding: "0.25rem 0",
            border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: "0.8rem", color: "var(--color-text-muted)",
          }}
        >
          <Flag size={13} aria-hidden="true" />
          {t("btnLabel")}
        </button>
      ) : <button
        type="button"
        onClick={() => setOpen(true)}
        title={t("btnLabel")}
        aria-label={t("btnLabel")}
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          justifyContent:  "center",
          width:           "36px",
          height:          "36px",
          border:          "1.5px solid var(--color-border)",
          borderRadius:    "8px",
          backgroundColor: "transparent",
          cursor:          "pointer",
          color:           "var(--color-text-muted)",
          transition:      "color 0.15s, border-color 0.15s, background-color 0.15s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color           = "var(--color-danger-text)";
          e.currentTarget.style.borderColor     = "var(--color-danger-text)";
          e.currentTarget.style.backgroundColor = "var(--color-danger-bg)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color           = "var(--color-text-muted)";
          e.currentTarget.style.borderColor     = "var(--color-border)";
          e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <Flag size={15} />
      </button>}

      {open && (
        <ReportModal
          professionalId={professionalId}
          professionalName={professionalName}
          userId={userId}
          reviewId={reviewId}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
