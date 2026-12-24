// =============================================================
// components/professional/ActionPanel.tsx
// =============================================================
// Sticky action panel for professional profile pages.
// Handles phone reveal + booking initiation, both gated behind auth.
//
// LAYOUT
//   Desktop (md+):  sticky card in the right sidebar (rendered by
//                   parent in a right-column div)
//   Mobile:         fixed bottom bar overlaid on the page
//
// BUTTON LAYOUT PER BOOKING MODE
//   contact → phone button only   (no booking button)
//   date    → phone button  +  "Επιλογή Ημερομηνίας" button
//   full    → phone button  +  "Ραντεβού online" button
//
//   The phone button is ALWAYS shown regardless of booking mode.
//   The booking button is an ADDITIONAL option for date/full modes.
//
// AUTH FLOW
//   Phone reveal → check Supabase session → show modal if logged out
//   Book button  → same check → placeholder form if logged in
//
// SECURITY NOTE
//   The phone number is not in the page. It comes from the server action
//   revealPhone(), which checks the login first.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { Phone, Calendar, Copy, Check } from "lucide-react";
import { useTranslations }   from "next-intl";
import { createClient }      from "@/lib/supabase/client";
import { useSay }            from "@/lib/say";
import { usePhone }          from "@/hooks/usePhone";
import LoginPromptModal           from "@/components/ui/LoginPromptModal";
import DateBookingForm            from "@/components/professional/DateBookingForm";
import type { AgainBooking }       from "@/components/professional/BookingExtras";
import FullCalendarBookingForm, {
  type ServiceItem,
}                                 from "@/components/professional/FullCalendarBookingForm";

// ── Props ──────────────────────────────────────────────────────
interface ActionPanelProps {
  professionalId: string;          // needed for phone-reveal tracking
  bookingMode:    "contact" | "date" | "full";
  bookingEnabled: boolean;
  proName:        string;
  /** Service catalog — passed through to FullCalendarBookingForm */
  services?:      ServiceItem[];
  /** see arrival_minutes() in migration 132 */
  arrival?:       number | null;
  /** "Book again" from an older booking: the form opens by itself, filled in */
  again?:         AgainBooking | null;
  /** The trade they were searching for (lib/trades.ts), or null */
  trade?:         string | null;
  /** The profile renders this twice and hides one; only the visible one may open */
  wide?:          boolean;
}

// ── Main component ────────────────────────────────────────────
export default function ActionPanel({
  professionalId,
  bookingMode,
  bookingEnabled,
  proName,
  services = [],
  arrival = null,
  again = null,
  trade = null,
  wide = false,
}: ActionPanelProps) {
  const t = useTranslations("profile");
  const say = useSay();

  const [copied,        setCopied]       = useState(false);
  const [modal,         setModal]        = useState<"login-phone" | "login-booking" | "booking" | null>(null);
  const { phone, state: phoneState, ask: handlePhoneClick } = usePhone(professionalId, trade, () => setModal("login-phone"));

  useEffect(() => {
    // md: in Tailwind, the width at which the profile swaps the two panels
    if (again && bookingEnabled && bookingMode !== "contact" && window.matchMedia("(min-width: 48rem)").matches === wide) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the width is known only in the browser
      setModal("booking");
    }
  }, [again, bookingEnabled, bookingMode, wide]);

  // ── Auth helpers ──────────────────────────────────────────
  async function getSession() {
    const supabase = createClient();
    const { data }  = await supabase.auth.getSession();
    return data.session;
  }

  async function handleBookClick() {
    const session = await getSession();
    if (!session) {
      setModal("login-booking");
      return;
    }
    setModal("booking");
  }

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard denied */
    }
  }

  // ── Shared button styles ──────────────────────────────────
  const primaryBtn: React.CSSProperties = {
    display:         "flex",
    alignItems:      "center",
    justifyContent:  "center",
    gap:             "0.5rem",
    width:           "100%",
    padding:         "0.875rem",
    backgroundColor: "var(--color-primary-fill)",
    color:           "#fff",
    border:          "none",
    minHeight:       "56px",
    borderRadius:    "999px",
    fontWeight:      700,
    fontSize:        "var(--type-2)",
    cursor:          "pointer",
    fontFamily:      "inherit",
    transition:      "opacity 0.15s",
  };

  const outlineBtn: React.CSSProperties = {
    ...primaryBtn,
    backgroundColor: "var(--color-bg-elevated)",
    color:           "var(--color-primary-text)",
    border:          "2px solid var(--color-primary)",
  };

  const ghostBtn: React.CSSProperties = {
    display:         "flex",
    alignItems:      "center",
    gap:             "0.375rem",
    background:      "none",
    border:          "none",
    cursor:          "pointer",
    color:           "var(--color-text-muted)",
    fontSize:        "0.8125rem",
    fontFamily:      "inherit",
    padding:         "0.25rem 0.5rem",
    borderRadius:    "6px",
  };

  // After a call the site knows nothing, so the customer says where they
  // come from, and the professional knows to send them a link for a review
  const sentMe = (
    <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.45, textAlign: "center", color: "var(--color-text)" }}>
      {say("Ξεκίνα με ένα ", "Start with: ")}<strong>{say("«Με στέλνει το Trustia!»", "“Trustia sent me!”")}</strong>
    </p>
  );

  // Asked at the moment they call, without a deadline: the job may come weeks later.
  // A message reminds them once, a few days after (run_review_requests, migration 181)
  const thenWrite = (
    <p style={{ margin: 0, fontSize: "0.8125rem", lineHeight: 1.45, textAlign: "center", color: "var(--color-text-muted)" }}>
      {say("Αν έρθει, γράψε δυο λόγια. Έτσι βρίσκουμε όλοι τους καλύτερους.", "If they come, write a few words. That is how we all find the best.")}
    </p>
  );

  // ── Phone reveal content ──────────────────────────────────
  const phoneContent =
    phoneState === "revealed" ? (
      <div>
        {/* Phone number display */}
        <div
          style={{
            display:         "flex",
            alignItems:      "center",
            justifyContent:  "space-between",
            padding:         "0.75rem 1rem",
            backgroundColor: "var(--color-primary-bg)",
            borderRadius:    "10px",
            marginBottom:    "0.5rem",
          }}
        >
          <span
            style={{
              fontWeight:  700,
              fontSize:    "1.125rem",
              color:       "var(--color-primary-text)",
              letterSpacing: "0.03em",
            }}
          >
            {phone}
          </span>
          <button
            type="button"
            onClick={copyPhone}
            style={ghostBtn}
            title={t("copyNumber")}
          >
            {copied ? <Check size={15} style={{ color: "var(--color-success-text)" }} /> : <Copy size={15} />}
            {copied ? t("copied") : t("copyAction")}
          </button>
        </div>

        <div style={{ margin: "0.75rem 0" }}>{sentMe}</div>

        {/* Mobile call button */}
        <a href={`tel:${phone}`} className="bell" style={{ width: "100%" }}>
          <Phone size={17} />
          {t("callAction")}
        </a>
        <div style={{ marginTop: "0.75rem" }}>{thenWrite}</div>
      </div>
    ) : (
      <>
        <button type="button" onClick={handlePhoneClick} aria-busy={phoneState === "loading"} className="bell" style={{ width: "100%" }}>
          <Phone size={20} aria-hidden="true" />
          {t("actionCall")}
        </button>
        {(phoneState === "error" || phoneState === "limit") && (
          <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
            {t(phoneState === "limit" ? "phoneLimit" : "phoneError")}
          </p>
        )}
      </>
    );

  // ── Booking button — ADDITIONAL option for date/full modes ──
  // Phone button above is always shown for ALL three booking modes.
  // This booking button is rendered only as an extra action alongside it.
  const bookingContent = bookingMode !== "contact" ? (
    <button
      type="button"
      onClick={handleBookClick}
      disabled={!bookingEnabled}
      style={{
        ...outlineBtn,
        opacity: bookingEnabled ? 1 : 0.5,
        cursor:  bookingEnabled ? "pointer" : "not-allowed",
      }}
    >
      <Calendar size={17} />
      {bookingMode === "full" ? t("bookOnline") : t("actionBookDate")}
    </button>
  ) : null;

  // ── Card content (full layout for desktop) ────────────────
  const fullCard = (
    <div
      style={{
        backgroundColor: "var(--color-bg-elevated)",
        borderRadius:    "var(--corner)",
        padding:         "1.5rem",
        display:         "flex",
        flexDirection:   "column",
        gap:             "0.875rem",
      }}
    >
      <p
        style={{
          fontSize:     "var(--type-3)",
          fontWeight:   800,
          color:        "var(--color-text)",
          margin:       0,
        }}
      >
        {t("contactWith", { firstName: proName.split(" ")[0] })}
      </p>

      {phoneContent}
      {bookingContent}

      <p
        style={{
          fontSize:  "0.775rem",
          color:     "var(--color-text-muted)",
          textAlign: "center",
          margin:    0,
        }}
      >
        {t("zeroCommission")}
      </p>
    </div>
  );

  // ── Mobile bar content (compact) ─────────────────────────
  const mobileBar = (
    <div
      style={{
        backgroundColor: "var(--color-bg-elevated)",
        borderRadius:    "var(--corner) var(--corner) 0 0",
        boxShadow:       "0 -6px 24px rgba(0,0,0,0.12)",
        padding:         "0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom))",
        display:         "flex",
        flexWrap:        "wrap", // the line about Trustia sits above the buttons
        gap:             "0.625rem",
        alignItems:      "center",
      }}
    >
      {phoneState === "revealed" ? (
        <>
          <div style={{ flex: "1 0 100%" }}>{sentMe}</div>
          <a href={`tel:${phone}`} className="bell" style={{ flex: 1 }}>
            <Phone size={20} aria-hidden="true" />
            {phone}
          </a>
          {bookingContent && (
            <div style={{ flex: "0 0 auto" }}>
              <button
                type="button"
                onClick={handleBookClick}
                disabled={!bookingEnabled}
                style={{
                  ...outlineBtn,
                  width:   "auto",
                  padding: "0.75rem 1.25rem",
                  opacity: bookingEnabled ? 1 : 0.5,
                  cursor:  bookingEnabled ? "pointer" : "not-allowed",
                }}
              >
                <Calendar size={16} aria-hidden="true" />
                {say("Ραντεβού", "Book")}
              </button>
            </div>
          )}
          <div style={{ flex: "1 0 100%" }}>{thenWrite}</div>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={handlePhoneClick}
            aria-busy={phoneState === "loading"}
            className="bell"
            style={{ flex: 1 }}
          >
            <Phone size={20} aria-hidden="true" />
            {phoneState === "limit" ? t("phoneLimit") : phoneState === "error" ? t("phoneError") : t("phoneBtn")}
          </button>
          {bookingContent && (
            <button
              type="button"
              onClick={handleBookClick}
              disabled={!bookingEnabled}
              style={{
                ...outlineBtn,
                flex:    "0 0 auto",
                width:   "auto",
                padding: "0.75rem 1.25rem",
                opacity: bookingEnabled ? 1 : 0.5,
                cursor:  bookingEnabled ? "pointer" : "not-allowed",
              }}
            >
              <Calendar size={16} aria-hidden="true" />
              {say("Ραντεβού", "Book")}
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      {/* ── Desktop sticky card (hidden on mobile) ── */}
      <div className="hidden md:block" style={{ position: "sticky", top: "80px" }}>
        {fullCard}
      </div>

      {/* ── Mobile fixed bottom bar (hidden on desktop) ── */}
      <div
        className="md:hidden"
        style={{
          position: "fixed",
          bottom:   0,
          left:     0,
          right:    0,
          zIndex:   100,
        }}
      >
        {mobileBar}
      </div>

      {/* ── Modals ── */}
      {modal === "login-phone" && (
        <LoginPromptModal
          message={t("loginToSeePhone")}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "login-booking" && (
        <LoginPromptModal
          message={t("loginToBook")}
          onClose={() => setModal(null)}
        />
      )}
      {/* Date mode — real booking form */}
      {modal === "booking" && bookingMode === "date" && (
        <DateBookingForm
          professionalId={professionalId}
          proName={proName}
          again={again}
          trade={trade}
          onClose={() => setModal(null)}
        />
      )}
      {/* Full calendar booking form */}
      {modal === "booking" && bookingMode === "full" && (
        <FullCalendarBookingForm
          professionalId={professionalId}
          proName={proName}
          services={services}
          arrival={arrival}
          again={again}
          trade={trade}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
