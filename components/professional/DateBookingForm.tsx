// =============================================================
// components/professional/DateBookingForm.tsx
// =============================================================
// Modal form for "date" booking mode (PRD §22 – Mode 2).
//
// FLOW
//   1. Customer picks a date and optionally writes a note
//   2. On submit:
//      a. Upsert a customers row for the logged-in user (in case
//         they registered as a professional and have no customer row)
//      b. INSERT into bookings with status = 'pending'
//   3. Success screen — professional sees the request in BookingsTab
//
// RLS: bookings_customer_insert requires
//   customer_id IN (SELECT id FROM customers WHERE user_id = auth.uid())
//   so we always resolve/create the customer row first.
// =============================================================

"use client";

import LateHourNote from "@/components/professional/LateHourNote";
import LandingObjects from "@/components/three/LandingObjects";
import React, { useRef, useState }  from "react";
import { X, CalendarDays, AlertCircle, Loader2 } from "lucide-react";
import { useTranslations }   from "next-intl";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";
import Button from "@/components/ui/Button";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useEscape } from "@/hooks/useEscape";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { createClient }      from "@/lib/supabase/client";
import { useSay }            from "@/lib/say";
import { nowInGreece }       from "@/lib/open-today";
import { PhotoPicker, useNewPhotos } from "@/components/booking/PhotoPicker";
import { addBookingPhotos } from "@/lib/booking-photos";
import { DemoBookingNote, BookingSent, BookingTerms, refusalText, type AgainBooking, type SentBooking, NameField, isNameOk, nameError, useCustomerName, PhoneField, isPhoneOk, useCustomerPhone, phoneError, JobPlaceField, useJobPlace } from "@/components/professional/BookingExtras";

// ── Props ──────────────────────────────────────────────────────
interface DateBookingFormProps {
  professionalId: string;
  proName:        string;   // full name — "Νίκος Παπαδόπουλος"
  /** "Book again": what the last booking had */
  again?:         AgainBooking | null;
  /** The trade they were searching for; the database keeps it only if it is one of the professional's */
  trade?:         string | null;
  onClose:        () => void;
}

// ── Today as YYYY-MM-DD (min value for date picker) ────────────
function todayISO(): string {
  return nowInGreece().date; // not toISOString(): in UTC it is still yesterday after midnight
}

// =============================================================
export default function DateBookingForm({
  professionalId,
  proName,
  again,
  trade = null,
  onClose,
}: DateBookingFormProps) {
  const t          = useTranslations("profile");
  const firstName  = proName.split(" ")[0];

  const [date,        setDate]        = useState("");
  const [description, setDescription] = useState(again?.description ?? "");
  const [phone,       setPhone]       = useCustomerPhone();
  const who = useCustomerName();
  const [jobPlace, setJobPlace, searchedPlace] = useJobPlace();
  const say = useSay();
  const [submitting,  setSubmitting]  = useState(false);
  const [sent,        setSent]        = useState<SentBooking | null>(null);
  const newPhotos = useNewPhotos();
  const [lostPhotos, setLostPhotos] = useState(0);
  const [error,       setError]       = useState("");

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef);
  useKeepFocus(dialogRef, `${submitting} ${!!sent}`);
  useEscape(onClose);

  // ── Submit ─────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    // Client-side validation
    if (!date) {
      setError(t("bookingErrorDate"));
      return;
    }
    if (date < todayISO()) {
      setError(t("bookingErrorPast"));
      return;
    }

    if (who.missing && !isNameOk(who.name)) {
      setError(nameError(say));
      document.getElementById("booking-name")?.focus();
      return;
    }
    if (!isPhoneOk(phone)) {
      setError(phoneError(say));
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();

      // ── Step 1: Resolve the customer row ──────────────────
      // The logged-in user may have registered as a professional
      // and never created a customer row — upsert to be safe.
      const { data: { user }, error: signInError } = await supabase.auth.getUser();
      if (!user) throw signInError ?? new Error("not authenticated");

      // Try to get existing customer row — also fetch display_name
      // so we can stamp the booking record for the professional's dashboard.
      const { data: existing } = await supabase
        .from("customers")
        .select("id, display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      let customerId:    string;
      let customerName:  string | null = null;

      if (existing) {
        customerId    = existing.id;
        customerName  = existing.display_name ?? null;
        if (!customerName && who.name.trim()) {
          customerName = who.name.trim();
          // For the next booking. This one goes even if the profile did not take it
          const { error: nameNotSaved } = await supabase.from("customers").update({ display_name: customerName }).eq("id", customerId);
          if (nameNotSaved) console.error("[booking] name not saved:", nameNotSaved.message);
        }
      } else {
        // Create customer row (happens when a professional books someone else's service)
        const nameFromMeta = user.user_metadata?.full_name ?? (who.name.trim() || null);
        const { data: created, error: createErr } = await supabase
          .from("customers")
          .insert({
            user_id:      user.id,
            email:        user.email ?? null,
            display_name: nameFromMeta,
          })
          .select("id")
          .single();

        if (createErr || !created) throw createErr ?? new Error("customer create failed");
        customerId   = created.id;
        customerName = nameFromMeta;
      }

      // ── Step 2: Insert the booking ────────────────────────
      const { data: saved, error: bookingErr } = await supabase
        .from("bookings")
        .insert({
          professional_id: professionalId,
          customer_id:     customerId,
          category_id:     trade,
          // Stamp customer contact so the professional sees who booked
          customer_name:   customerName,
          customer_phone:  phone.trim() || null,
          customer_email:  user.email ?? null,
          booking_date:    date,
          booking_mode:    "date",
          description:     description.trim() || null,
          area_id:         jobPlace?.id ?? null, // where the job is
          status:          "pending",
        })
        .select("id, response_deadline")
        .single<SentBooking>();

      if (bookingErr) throw bookingErr;
      // Email the professional; the booking stands even if this fails
      void sendWaitingEmails().catch(() => {});
      // The photos need the booking's id. If they fail, the request has still been sent
      if (newPhotos.photos.length > 0)
        setLostPhotos(await addBookingPhotos(supabase, saved.id, newPhotos.photos.map((p) => p.blob)).catch(() => newPhotos.photos.length));

      setSent(saved);
    } catch (err: unknown) {
      console.error("[DateBookingForm] submit error:", err);
      setError(refusalText(err, say) ?? t("bookingErrorFail"));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Overlay + card wrapper ─────────────────────────────────
  return (
    <div
      onClick={onClose}
      style={{
        position:        "fixed",
        inset:           0,
        backgroundColor: "rgba(0,0,0,0.55)",
        zIndex:          500,
        display:         "flex",
        alignItems:      "center",
        justifyContent:  "center",
        padding:         "1rem",
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={say(`Ραντεβού: ${proName}`, `Booking: ${proName}`)}
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          borderRadius:    "16px",
          padding:         "2rem",
          maxWidth:        "440px",
          width:           "100%",
          maxHeight:       "90vh",
          overflowY:       "auto",
          position:        "relative",
          boxShadow:       "0 20px 60px rgba(0,0,0,0.25)",
        }}
      >
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label={say("Κλείσιμο", "Close")}
          style={{
            position:  "absolute",
            top:       "1rem",
            right:     "1rem",
            background:"none",
            border:    "none",
            cursor:    "pointer",
            color:     "var(--color-text-muted)",
            display:   "flex",
            padding:   "0.25rem",
          }}
        >
          <X size={20} />
        </button>

        {/* ── Success state ── */}
        {sent ? (
          <div style={{ textAlign: "center", padding: "0.5rem 0" }}>
            <LandingObjects name="calendar" size={112} />
            <h2
              style={{
                fontSize:     "1.125rem",
                fontWeight:   800,
                color:        "var(--color-text)",
                margin:       "0 0 0.5rem",
              }}
            >
              {t("bookingSuccessTitle")}
            </h2>
            <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)", margin: "0 0 0.375rem", lineHeight: 1.6 }}>
              {t("bookingSuccessDesc", { firstName })}
            </p>
            <BookingSent booking={sent} lostPhotos={lostPhotos} />
            <Button variant="ghost" fullWidth onClick={onClose}>{t("bookingFullClose")}</Button>
          </div>
        ) : (
          /* ── Form state ── */
          <>
            {/* Header */}
            <div style={{ marginBottom: "1.5rem" }}>
              <div
                style={{
                  display:         "inline-flex",
                  alignItems:      "center",
                  justifyContent:  "center",
                  width:           "44px",
                  height:          "44px",
                  backgroundColor: "var(--color-primary-bg)",
                  borderRadius:    "12px",
                  marginBottom:    "0.875rem",
                }}
              >
                <CalendarDays size={22} style={{ color: "var(--color-primary-text)" }} />
              </div>
              <h2
                style={{
                  fontSize:   "1.125rem",
                  fontWeight: 800,
                  color:      "var(--color-text)",
                  margin:     "0 0 0.375rem",
                }}
              >
                {t("bookingDateTitle")}
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
                {t("bookingDateSub", { firstName })}
              </p>
            </div>

            <DemoBookingNote />

            <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: "1.125rem" }}>

              {/* Error banner */}
              {error && (
                <div
                  role="alert"
                  style={{
                    display:         "flex",
                    alignItems:      "flex-start",
                    gap:             "0.5rem",
                    padding:         "0.75rem 1rem",
                    backgroundColor: "var(--color-danger-bg)",
                    border:          "1px solid var(--color-danger-border)",
                    borderRadius:    "8px",
                    color:           "var(--color-danger-text)",
                    fontSize:        "0.875rem",
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
                  {error}
                </div>
              )}

              {/* Date picker */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
                <label
                  htmlFor="booking-date"
                  style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}
                >
                  {t("bookingDateLabel")}
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={date}
                  onChange={(e) => { setDate(e.target.value); setError(""); }}
                  min={todayISO()}
                  required
                  style={{
                    padding:      "0.625rem 0.875rem",
                    border:       `1.5px solid ${error && !date ? "var(--color-danger-text)" : "var(--color-border)"}`,
                    borderRadius: "8px",
                    fontSize:     "0.9rem",
                    fontFamily:   "inherit",
                    outline:      "none",
                    color:        "var(--color-text)",
                    width:        "100%",
                    boxSizing:    "border-box",
                  }}
                />
              </div>

              {/* Description textarea */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
                <label
                  htmlFor="booking-desc"
                  style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}
                >
                  {t("bookingDescLabel")}
                </label>
                <textarea
                  id="booking-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("bookingDescPlaceholder")}
                  rows={3}
                  maxLength={500}
                  style={{
                    padding:      "0.625rem 0.875rem",
                    border:       "1.5px solid var(--color-border)",
                    borderRadius: "8px",
                    fontSize:     "0.875rem",
                    fontFamily:   "inherit",
                    lineHeight:   1.6,
                    resize:       "vertical",
                    outline:      "none",
                    color:        "var(--color-text)",
                    width:        "100%",
                    boxSizing:    "border-box",
                  }}
                />
              </div>

              <JobPlaceField professionalId={professionalId} value={jobPlace} start={searchedPlace} onChange={setJobPlace} />

              <PhotoPicker value={newPhotos} disabled={submitting} />

              {who.missing && <NameField value={who.name} onChange={(v) => { who.setName(v); setError(""); }} disabled={submitting} />}

              <PhoneField value={phone} onChange={(v) => { setPhone(v); setError(""); }} disabled={submitting} />

              <LateHourNote date={date} time={null} />

              {/* Submit */}
              <button
                type="submit"
                disabled={submitting}
                style={{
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
                  fontSize:        "1rem",
                  fontWeight:      700,
                  fontFamily:      "inherit",
                  cursor:          submitting ? "wait" : "pointer",
                  marginTop:       "0.25rem",
                }}
              >
                {submitting
                  ? <><Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> {t("bookingSubmitting")}</>
                  : <><CalendarDays size={17} /> {t("bookingSubmit")}</>
                }
              </button>
              <BookingTerms />
            </form>
          </>
        )}
      </div>

      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
    </div>
  );
}
