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
//   full    → phone button  +  "Κράτηση Online" button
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
import { revealPhone }       from "@/app/actions/reveal-phone";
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
  /** "Book again" from an older booking: the form opens by itself, filled in */
  again?:         AgainBooking | null;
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
  again = null,
  wide = false,
}: ActionPanelProps) {
  const t = useTranslations("profile");
  const say = useSay();

  // The number is empty until the server hands it over (see handlePhoneClick)
  const [phone,         setPhone]        = useState("");
  const [phoneState,    setPhoneState]   = useState<"idle" | "loading" | "revealed" | "error" | "limit" | "confirm">("idle");
  // The number was given to an account whose email is not confirmed yet
  const [confirmFirst,  setConfirmFirst] = useState(false);
  const [copied,        setCopied]       = useState(false);
  const [modal,         setModal]        = useState<"login-phone" | "login-booking" | "booking" | null>(null);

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

  async function handlePhoneClick() {
    if (phoneState === "revealed" || phoneState === "loading") return;
    setPhoneState("loading");

    // The server checks the login and only then sends the number
    const result = await revealPhone(professionalId).catch(
      () => ({ ok: false, reason: "error" }) as const,
    );
    if (!result.ok) {
      setPhoneState(result.reason === "login" ? "idle" : result.reason);
      if (result.reason === "login") setModal("login-phone");
      return;
    }
    setPhone(result.phone);
    setConfirmFirst(result.confirmFirst === true);
    setPhoneState("revealed");

    // Signed up but not confirmed yet: there is no session to count with,
    // and the database has already counted this one (migration 165).
    if (result.confirmFirst) return;

    // Fire-and-forget: increment phone_reveals counter via SECURITY DEFINER RPC.
    // Non-fatal — UI is never blocked by this call.
    const supabase = createClient();
    supabase
      .rpc("increment_phone_reveal", { prof_id: professionalId })
      .then(({ error }) => {
        if (error) console.warn("[ActionPanel] phone reveal track:", error.message);
      });
  }

  // Arriving straight from the sign-up page (…?phone=open): the person
  // pressed "Phone" before signing up, so the number opens without a second
  // press. Once, and the mark leaves the address so that a reload or a
  // shared link does not repeat it.
  useEffect(() => {
    const here = new URL(window.location.href);
    if (here.searchParams.get("phone") !== "open") return;
    // The page mounts this panel twice (sidebar and phone bar), each with its
    // own state, so the mark is taken away a moment later: both must see it.
    // The second request for the same number costs nothing (migration 165).
    here.searchParams.delete("phone");
    window.setTimeout(() => {
      window.history.replaceState(null, "", here.pathname + here.search + here.hash);
      void handlePhoneClick();
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on arrival only
  }, []);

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
    borderRadius:    "10px",
    fontWeight:      700,
    fontSize:        "1rem",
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

  // Signed up, not confirmed yet: the number is here, and one line says what
  // the email is still needed for. No button: the link is in their mailbox.
  const confirmNote = confirmFirst && (
    <p style={{ margin: "0 0 0.75rem", fontSize: "0.8125rem", lineHeight: 1.45, textAlign: "center", color: "var(--color-text-muted)" }}>
      {say("Σου στείλαμε ένα email. Πάτησε τον σύνδεσμό του όταν θελήσεις ραντεβού ή κριτική.",
           "We sent you an email. Press its link when you want an appointment or a review.")}
    </p>
  );
  const confirmToSeeMore = say("Για άλλα τηλέφωνα, πάτησε πρώτα τον σύνδεσμο στο email που σου στείλαμε.",
                               "For more numbers, first press the link in the email we sent you.");

  // After a call the site knows nothing, so the customer says where they
  // come from, and the professional knows to send them a link for a review
  const sentMe = (
    <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.45, textAlign: "center", color: "var(--color-text)" }}>
      {say("Ξεκίνα με ένα ", "Start with: ")}<strong>{say("«Με στέλνει το Trustia!»", "“Trustia sent me!”")}</strong>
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
        {confirmNote}

        {/* Mobile call button */}
        <a
          href={`tel:${phone}`}
          style={{
            ...primaryBtn,
            textDecoration: "none",
          }}
        >
          <Phone size={17} />
          {t("callAction")}
        </a>
      </div>
    ) : (
      <>
        <button type="button" onClick={handlePhoneClick} disabled={phoneState === "loading"} style={primaryBtn}>
          <Phone size={17} />
          {t("actionCall")}
        </button>
        {(phoneState === "error" || phoneState === "limit" || phoneState === "confirm") && (
          <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
            {phoneState === "confirm" ? confirmToSeeMore : t(phoneState === "limit" ? "phoneLimit" : "phoneError")}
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
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "16px",
        padding:         "1.5rem",
        display:         "flex",
        flexDirection:   "column",
        gap:             "0.875rem",
      }}
    >
      <p
        style={{
          fontSize:     "0.75rem",
          fontWeight:   700,
          textTransform:"uppercase",
          letterSpacing:"0.06em",
          color:        "var(--color-text-muted)",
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
        borderTop:       "1.5px solid var(--color-border)",
        padding:         "0.75rem 1rem",
        display:         "flex",
        flexWrap:        "wrap", // the line about Trustia sits above the buttons
        gap:             "0.625rem",
        alignItems:      "center",
      }}
    >
      {phoneState === "revealed" ? (
        <>
          <div style={{ flex: "1 0 100%" }}>{sentMe}</div>
          <a
            href={`tel:${phone}`}
            style={{
              flex:            1,
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
              gap:             "0.375rem",
              padding:         "0.75rem",
              backgroundColor: "var(--color-primary-fill)",
              color:           "#fff",
              borderRadius:    "10px",
              fontWeight:      700,
              fontSize:        "0.9375rem",
              textDecoration:  "none",
            }}
          >
            <Phone size={16} />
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
                  padding: "0.75rem 1rem",
                  opacity: bookingEnabled ? 1 : 0.5,
                  cursor:  bookingEnabled ? "pointer" : "not-allowed",
                }}
              >
                <Calendar size={16} aria-hidden="true" />
                {say("Ραντεβού", "Book")}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={handlePhoneClick}
            disabled={phoneState === "loading"}
            style={{ ...primaryBtn, flex: 1, padding: "0.75rem" }}
          >
            <Phone size={16} />
            {phoneState === "limit" ? t("phoneLimit") : phoneState === "error" ? t("phoneError") : phoneState === "confirm" ? say("Πρώτα το email", "Email first") : t("phoneBtn")}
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
                padding: "0.75rem 1rem",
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
          onClose={() => setModal(null)}
        />
      )}
      {/* Full calendar booking form */}
      {modal === "booking" && bookingMode === "full" && (
        <FullCalendarBookingForm
          professionalId={professionalId}
          proName={proName}
          services={services}
          again={again}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
