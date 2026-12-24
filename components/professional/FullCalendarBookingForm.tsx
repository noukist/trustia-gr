// =============================================================
// components/professional/FullCalendarBookingForm.tsx
// =============================================================
// Modal form for "full" booking mode (PRD §22 – Mode 3).
//
// FLOW
//   Step 1 — Select services (checkboxes, running total)
//   Step 2 — Pick date → async load available time slots
//   Step 3 — Review summary + optional description → submit
//
// TIME SLOT GENERATION
//   • Fetches availability_slots for the chosen day_of_week
//   • Checks if the specific date is blocked
//   • Fetches existing pending/confirmed bookings for that date
//   • Generates slots of `totalDuration` minutes every 30 min,
//     skipping any that overlap with existing bookings
//
// BOOKING INSERT
//   booking_mode = 'full', start_time + end_time set,
//   services JSONB array, total_price stored.
// =============================================================

"use client";

import FreeDays from "@/components/booking/FreeDays";
import LateHourNote from "@/components/professional/LateHourNote";
import { ModeLabel } from "@/components/ui/ServiceIcons";
import LandingObjects from "@/components/three/LandingObjects";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { X, ChevronLeft, Loader2 }   from "lucide-react";
import { useTranslations, useLocale }               from "next-intl";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useEscape } from "@/hooks/useEscape";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { createClient }                             from "@/lib/supabase/client";
import { hourText, priceText, totalText }          from "@/lib/bookings";
import { nowInGreece }                              from "@/lib/open-today";
import { freeSlots, minToTime, timeToMin }          from "@/lib/slots";
import { PhotoPicker, useNewPhotos } from "@/components/booking/PhotoPicker";
import { addBookingPhotos } from "@/lib/booking-photos";
import { DemoBookingNote, BookingSent, BookingTerms, refusalText, type AgainBooking, type SentBooking, NameField, isNameOk, nameError, useCustomerName, PhoneField, isPhoneOk, useCustomerPhone, phoneError, JobPlaceField, useJobPlace } from "@/components/professional/BookingExtras";
import { useFormat } from "@/lib/format";

// ── Types ─────────────────────────────────────────────────────

export interface ServiceItem {
  id:               string;
  name_el:          string;
  name_en:          string | null;
  duration_minutes: number;
  /** null: by agreement */
  price:            number | null;
}

interface FullCalendarBookingFormProps {
  professionalId: string;
  proName:        string;
  services:       ServiceItem[];
  /** Minutes within which the professional arrives; null: exactly at the hour */
  arrival:        number | null;
  /** "Book again": what the last booking had */
  again?:         AgainBooking | null;
  /** The trade they were searching for; the database keeps it only if it is one of the professional's */
  trade?:         string | null;
  onClose:        () => void;
}

type Step = 1 | 2 | 3;

// ── Helpers ───────────────────────────────────────────────────

function todayISO(): string {
  return nowInGreece().date; // not toISOString(): in UTC it is still yesterday after midnight
}

// ── Component ─────────────────────────────────────────────────

export default function FullCalendarBookingForm({
  professionalId,
  proName,
  services,
  arrival,
  again,
  trade = null,
  onClose,
}: FullCalendarBookingFormProps) {
  const t      = useTranslations("profile");
  const locale = useLocale();
  const firstName = proName.split(" ")[0];

  // ── State ─────────────────────────────────────────────────
  const [step,             setStep]             = useState<Step>(() => services.some((s) => again?.serviceIds.includes(s.id)) ? 2 : 1); // "book again" starts at the day
  const [selectedIds,      setSelectedIds]      = useState<Set<string>>(() => new Set(services.filter((s) => again?.serviceIds.includes(s.id)).map((s) => s.id)));
  const [selectedDate,     setSelectedDate]     = useState("");
  const [availableSlots,   setAvailableSlots]   = useState<string[]>([]);
  const [loadingSlots,     setLoadingSlots]     = useState(false);
  const [slotsFailed,      setSlotsFailed]      = useState(false); // not the same as "no free hour"
  const [selectedSlot,     setSelectedSlot]     = useState<string | null>(null);
  const [description,      setDescription]      = useState(again?.description ?? "");
  const say = useSay();
  const fmt = useFormat();
  const [phone,            setPhone]            = useCustomerPhone();
  const who = useCustomerName();
  const [jobPlace, setJobPlace, searchedPlace] = useJobPlace();
  const [submitting,       setSubmitting]       = useState(false);
  const [sent,             setSent]             = useState<SentBooking | null>(null);
  const newPhotos = useNewPhotos();
  const [lostPhotos, setLostPhotos] = useState(0);
  const [error,            setError]            = useState("");
  const [validationMsg,    setValidationMsg]    = useState("");

  // ── Derived totals ────────────────────────────────────────
  const selectedServices = services.filter((s) => selectedIds.has(s.id));
  const totalDuration    = selectedServices.reduce((sum, s) => sum + s.duration_minutes, 0);
  // As sum() in check_new_booking(): a service by agreement is passed over, and only those give null
  const priced           = selectedServices.filter((s) => s.price !== null);
  const totalPrice       = priced.length ? priced.reduce((sum, s) => sum + Number(s.price), 0) : null;

  // ── Close on Escape ───────────────────────────────────────
  useEscape(onClose);

  // ── Prevent body scroll ───────────────────────────────────
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  // ── Fetch slots when date or services change (on step 2) ──
  const fetchSlots = useCallback(async (date: string) => {
    if (!date || totalDuration === 0) {
      setAvailableSlots([]);
      return;
    }
    setLoadingSlots(true);
    setSlotsFailed(false);
    setAvailableSlots([]);
    setSelectedSlot(null);

    try {
      setAvailableSlots(await freeSlots(createClient(), professionalId, date, totalDuration));
    } catch (err) {
      console.error("[FullCalendarBookingForm] fetchSlots error:", err);
      setSlotsFailed(true);
      setAvailableSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, [professionalId, totalDuration]);

  // Refetch when date changes (only if on step 2)
  useEffect(() => {
    if (step === 2 && selectedDate) {
      fetchSlots(selectedDate);
    }
  }, [step, selectedDate, fetchSlots]);

  // ── Toggle service selection ──────────────────────────────
  function toggleService(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
    // Slots must be re-fetched if duration changes
    setSelectedSlot(null);
  }

  // ── Navigation ────────────────────────────────────────────
  function goToStep2() {
    if (selectedIds.size === 0) {
      setValidationMsg(t("bookingFullSelectMin"));
      return;
    }
    setValidationMsg("");
    setStep(2);
  }

  function goToStep3() {
    if (!selectedDate) {
      setValidationMsg(t("bookingErrorDate"));
      return;
    }
    if (!selectedSlot) {
      setValidationMsg(t("bookingFullPickTime"));
      return;
    }
    setValidationMsg("");
    setStep(3);
  }

  // ── Submit ────────────────────────────────────────────────
  async function handleSubmit() {
    setError("");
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

      // Auth check
      const { data: { user }, error: signInError } = await supabase.auth.getUser();
      if (!user) throw signInError ?? new Error("not authenticated");

      // Resolve / create customer row.
      // Also fetch display_name so we can stamp the booking
      // record — the professional's BookingsTab reads these columns
      // to show who made the booking.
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

      // Calculate end time from selected slot + total duration
      const startMin  = timeToMin(selectedSlot!);
      const endTime   = minToTime(startMin + totalDuration);

      // Build services JSONB (matches the bookings.services column shape)
      const servicesPayload = selectedServices.map((s) => ({
        service_id: s.id,
        name:       locale === "en" && s.name_en ? s.name_en : s.name_el,
        duration:   s.duration_minutes,
        price:      s.price === null ? null : Number(s.price),
      }));

      const { data: saved, error: bookingErr } = await supabase
        .from("bookings")
        .insert({
          professional_id: professionalId,
          customer_id:     customerId,
          category_id:     trade,
          // Stamp customer contact so the professional can see who booked
          // without needing a JOIN to the customers table.
          customer_name:   customerName,
          customer_phone:  phone.trim() || null,
          customer_email:  user.email ?? null,
          booking_date:    selectedDate,
          start_time:      selectedSlot,
          end_time:        endTime,
          // booking_time mirrors start_time — column exists in live DB without a migration
          booking_time:    selectedSlot,
          booking_mode:    "full",
          status:          "pending",
          services:        servicesPayload,
          total_price:     totalPrice,
          description:     description.trim() || null,
          area_id:         jobPlace?.id ?? null, // where the job is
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
      console.error("[FullCalendarBookingForm] submit error:", err);
      setError(refusalText(err, say) ?? t("bookingErrorFail"));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Format date for display ───────────────────────────────
  const formattedDate = selectedDate
    ? fmt.weekday(selectedDate)
    : "";

  // ── Shared styles ─────────────────────────────────────────
  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "0.625rem 0.875rem",
    border: "1.5px solid var(--color-border)", borderRadius: "8px",
    fontSize: "0.95rem", fontFamily: "inherit", color: "var(--color-text)",
    backgroundColor: "var(--color-bg-elevated)", outline: "none", boxSizing: "border-box",
  };

  // ─────────────────────────────────────────────────────────
  // SUCCESS SCREEN
  // ─────────────────────────────────────────────────────────
  if (sent) {
    return (
      <Overlay onClose={onClose}>
        <Card onClose={onClose}>
          <div style={{ textAlign: "center", padding: "1rem 0" }}>
            <LandingObjects name="calendar" size={112} />
            <h2 style={{ fontWeight: 800, fontSize: "1.25rem", color: "var(--color-text)", margin: "0 0 0.5rem" }}>
              {t("bookingFullSuccessTitle")}
            </h2>
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", lineHeight: 1.6, margin: "0 0 1.5rem" }}>
              {t("bookingFullSuccessDesc", { firstName })}
            </p>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", marginBottom: "1.5rem" }}>
              <ModeLabel mode="full" size={16}>{formattedDate} · {selectedSlot && hourText({ start_time: selectedSlot, end_time: null, arrival_minutes: arrival }, say)}</ModeLabel>
            </p>
            <BookingSent booking={sent} lostPhotos={lostPhotos} />
            <Button variant="ghost" fullWidth onClick={onClose}>{t("bookingFullClose")}</Button>
          </div>
        </Card>
      </Overlay>
    );
  }

  // ─────────────────────────────────────────────────────────
  // STEP INDICATOR
  // ─────────────────────────────────────────────────────────
  const STEPS = [t("bookingFullStep1"), t("bookingFullStep2"), t("bookingFullStep3")];

  const stepIndicator = (
    <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", marginBottom: "1.5rem" }}>
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const active    = step === n;
        const completed = step > n;
        return (
          <React.Fragment key={label}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
              <div
                style={{
                  width:           "22px", height: "22px", borderRadius: "50%",
                  backgroundColor: completed || active ? "var(--color-primary-fill)" : "var(--color-border)",
                  color:           "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize:        "0.7rem", fontWeight: 700, flexShrink: 0,
                }}
              >
                {completed ? "✓" : n}
              </div>
              {/* On a phone only the current step has room for its name */}
              <span
                className={active ? undefined : "hidden sm:inline"}
                style={{
                  fontSize: "0.75rem", fontWeight: active ? 700 : 400,
                  color: active ? "var(--color-text)" : "var(--color-text-muted)",
                  whiteSpace: "nowrap",
                }}
              >
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div style={{ flex: 1, height: "1px", backgroundColor: "var(--color-border)", minWidth: "8px" }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );

  // ─────────────────────────────────────────────────────────
  // STEP 1 — Service selection
  // ─────────────────────────────────────────────────────────
  if (step === 1) {
    return (
      <Overlay onClose={onClose}>
        <Card onClose={onClose} title={t("bookingFullStep1")}>
          {stepIndicator}
          <DemoBookingNote />

          {services.length === 0 ? (
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", textAlign: "center", padding: "2rem 0" }}>
              {t("bookingFullNoServices")}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginBottom: "1.25rem" }}>
              {services.map((s) => {
                const isChecked = selectedIds.has(s.id);
                const name = locale === "en" && s.name_en ? s.name_en : s.name_el;
                return (
                  <label
                    key={s.id}
                    style={{
                      display:         "flex", alignItems: "center", gap: "0.875rem",
                      padding:         "0.875rem 1rem",
                      border:          `1.5px solid ${isChecked ? "var(--color-primary)" : "var(--color-border)"}`,
                      borderRadius:    "10px",
                      cursor:          "pointer",
                      backgroundColor: isChecked ? "var(--color-primary-bg)" : "var(--color-bg-elevated)",
                      transition:      "border-color 0.12s, background-color 0.12s",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleService(s.id)}
                      style={{ width: "16px", height: "16px", accentColor: "var(--color-primary)", flexShrink: 0, cursor: "pointer" }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontWeight: 600, fontSize: "0.9rem", color: "var(--color-text)", margin: 0, overflowWrap: "anywhere" }}>
                        {name}
                      </p>
                      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: "0.15rem 0 0" }}>
                        {fmt.duration(s.duration_minutes)}
                      </p>
                    </div>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-primary-text)", flexShrink: 0 }}>
                      {priceText(s.price, say)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {/* Running total */}
          {selectedIds.size > 0 && (
            <div
              style={{
                display: "flex", justifyContent: "space-between",
                padding: "0.75rem 1rem",
                backgroundColor: "var(--color-primary-bg)",
                borderRadius: "10px", marginBottom: "1.25rem",
              }}
            >
              <span style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
                {t("bookingFullDuration")}: <strong style={{ color: "var(--color-text)" }}>{fmt.duration(totalDuration)}</strong>
              </span>
              <span style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
                {t("bookingFullTotal")}: <strong style={{ color: "var(--color-primary-text)" }}>
                  {totalText(selectedServices, say)}
                </strong>
              </span>
            </div>
          )}

          {validationMsg && (
            <p style={{ color: "var(--color-danger-text)", fontSize: "0.8rem", margin: "0 0 0.75rem" }}>{validationMsg}</p>
          )}

          <button
            onClick={goToStep2}
            disabled={services.length === 0}
            style={{
              width: "100%", padding: "0.75rem",
              backgroundColor: services.length === 0 ? "var(--color-border)" : "var(--color-primary-fill)",
              color: "#fff", border: "none", borderRadius: "10px",
              fontWeight: 700, fontSize: "0.9375rem", fontFamily: "inherit",
              cursor: services.length === 0 ? "default" : "pointer",
            }}
          >
            {t("bookingFullNextStep")}
          </button>
        </Card>
      </Overlay>
    );
  }

  // ─────────────────────────────────────────────────────────
  // STEP 2 — Date & time slot
  // ─────────────────────────────────────────────────────────
  if (step === 2) {
    return (
      <Overlay onClose={onClose}>
        <Card onClose={onClose} title={t("bookingFullStep2")}>
          {stepIndicator}

          <FreeDays
            professionalId={professionalId} minutes={totalDuration} value={selectedDate}
            onPick={(day) => { setSelectedDate(day); setSelectedSlot(null); setValidationMsg(""); }}
          />

          {/* Date picker */}
          <div style={{ marginBottom: "1.25rem" }}>
            <label htmlFor="booking-date" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.5rem" }}>
              {t("bookingDateLabel")}
            </label>
            <input
              id="booking-date"
              type="date"
              value={selectedDate}
              min={todayISO()}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedSlot(null);
                setValidationMsg("");
              }}
              style={inputStyle}
            />
          </div>

          {/* Time slots */}
          {selectedDate && (
            <div role="group" aria-labelledby="booking-time-label" style={{ marginBottom: "1.25rem" }}>
              <span id="booking-time-label" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.625rem" }}>
                {t("bookingFullPickTime")}
              </span>
              {loadingSlots ? (
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-text-muted)", fontSize: "0.875rem" }}>
                  <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
                  {t("bookingFullLoadingSlots")}
                </div>
              ) : slotsFailed ? (
                <p role="alert" style={{ fontSize: "0.875rem", color: "var(--color-danger-text)", margin: 0 }}>
                  {say("Δεν φορτώθηκαν οι ώρες.", "The hours did not load.")}{" "}
                  <Button size="sm" variant="ghost" onClick={() => fetchSlots(selectedDate)}>{say("Δοκίμασε ξανά", "Try again")}</Button>
                </p>
              ) : availableSlots.length === 0 ? (
                <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
                  {t("bookingFullNoSlots")}
                </p>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                  {availableSlots.map((slot) => {
                    const isSelected = selectedSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => { setSelectedSlot(slot); setValidationMsg(""); }}
                        style={{
                          padding:         "0.5rem 0.875rem",
                          border:          `1.5px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                          borderRadius:    "8px",
                          backgroundColor: isSelected ? "var(--color-primary-fill)" : "var(--color-bg-elevated)",
                          color:           isSelected ? "#fff" : "var(--color-text)",
                          fontWeight:      isSelected ? 700 : 500,
                          fontSize:        "0.875rem",
                          fontFamily:      "inherit",
                          cursor:          "pointer",
                          transition:      "all 0.1s",
                        }}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              )}
              {arrival && availableSlots.length > 0 && (
                <p aria-live="polite" style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)" }}>
                  {selectedSlot
                    ? <strong>{hourText({ start_time: selectedSlot, end_time: null, arrival_minutes: arrival }, say)}</strong>
                    : say("Η άφιξη γίνεται μέσα σε δύο ώρες από την ώρα που διαλέγεις, γιατί η προηγούμενη δουλειά μπορεί να αργήσει.", "They arrive within two hours of the time you choose, because the job before may take longer.")}
                </p>
              )}
            </div>
          )}

          {validationMsg && (
            <p style={{ color: "var(--color-danger-text)", fontSize: "0.8rem", margin: "0 0 0.75rem" }}>{validationMsg}</p>
          )}

          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button
              type="button"
              onClick={() => { setStep(1); setValidationMsg(""); }}
              style={{
                display: "flex", alignItems: "center", gap: "0.375rem",
                padding: "0.75rem 1rem", border: "1.5px solid var(--color-border)",
                borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)",
                fontWeight: 600, fontSize: "0.875rem", fontFamily: "inherit", cursor: "pointer",
              }}
            >
              <ChevronLeft size={16} /> {t("bookingFullBack")}
            </button>
            <button
              onClick={goToStep3}
              style={{
                flex: 1, padding: "0.75rem",
                backgroundColor: "var(--color-primary-fill)",
                color: "#fff", border: "none", borderRadius: "10px",
                fontWeight: 700, fontSize: "0.9375rem", fontFamily: "inherit", cursor: "pointer",
              }}
            >
              {t("bookingFullNextStep")}
            </button>
          </div>
        </Card>
      </Overlay>
    );
  }

  // ─────────────────────────────────────────────────────────
  // STEP 3 — Confirm
  // ─────────────────────────────────────────────────────────
  return (
    <Overlay onClose={onClose}>
      <Card onClose={onClose} title={t("bookingFullStep3")}>
        {stepIndicator}

        {/* Summary */}
        <div
          style={{
            backgroundColor: "var(--color-bg-light)", borderRadius: "12px",
            padding: "1rem", marginBottom: "1.25rem",
            display: "flex", flexDirection: "column", gap: "0.5rem",
          }}
        >
          {selectedServices.map((s) => {
            const name = locale === "en" && s.name_en ? s.name_en : s.name_el;
            return (
              <div key={s.id} style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", fontSize: "0.875rem" }}>
                <span style={{ color: "var(--color-text)", minWidth: 0, overflowWrap: "anywhere" }}>{name}</span>
                <span style={{ color: "var(--color-text-muted)" }}>
                  {priceText(s.price, say)}
                </span>
              </div>
            );
          })}
          <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "0.5rem", display: "flex", justifyContent: "space-between", fontSize: "0.875rem" }}>
            <span style={{ color: "var(--color-text-muted)" }}>
              <ModeLabel mode="full" size={16}>{formattedDate} · {selectedSlot && hourText({ start_time: selectedSlot, end_time: null, arrival_minutes: arrival }, say)}</ModeLabel>
            </span>
            <span style={{ fontWeight: 700, color: "var(--color-primary-text)" }}>
              {totalText(selectedServices, say)}
            </span>
          </div>
        </div>

        {/* Description */}
        <div style={{ marginBottom: "1.25rem" }}>
          <label htmlFor="booking-desc" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {t("bookingDescLabel")}
          </label>
          <textarea
            id="booking-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder={t("bookingDescPlaceholder")}
            disabled={submitting}
            style={{ ...inputStyle, resize: "vertical", lineHeight: 1.6 }}
          />
        </div>

        <div style={{ marginBottom: "1.25rem" }}>
          <JobPlaceField professionalId={professionalId} value={jobPlace} start={searchedPlace} onChange={setJobPlace} />
        </div>

        <div style={{ marginBottom: "1.25rem" }}>
          <PhotoPicker value={newPhotos} disabled={submitting} />
        </div>

        {who.missing && <div style={{ marginBottom: "1.25rem" }}><NameField value={who.name} onChange={(v) => { who.setName(v); setError(""); }} disabled={submitting} /></div>}

        <div style={{ marginBottom: "1.25rem" }}>
          <PhoneField value={phone} onChange={(v) => { setPhone(v); setError(""); }} disabled={submitting} />
        </div>

        <div style={{ marginBottom: "1.25rem" }}>
          <LateHourNote date={selectedDate} time={selectedSlot} />
        </div>

        {error && (
          <p role="alert" style={{ color: "var(--color-danger-text)", fontSize: "0.875rem", margin: "0 0 0.75rem" }}>{error}</p>
        )}

        <div style={{ display: "flex", gap: "0.75rem" }}>
          <button
            type="button"
            onClick={() => { setStep(2); setError(""); }}
            disabled={submitting}
            style={{
              display: "flex", alignItems: "center", gap: "0.375rem",
              padding: "0.75rem 1rem", border: "1.5px solid var(--color-border)",
              borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)",
              fontWeight: 600, fontSize: "0.875rem", fontFamily: "inherit",
              cursor: submitting ? "default" : "pointer",
            }}
          >
            <ChevronLeft size={16} /> {t("bookingFullBack")}
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            style={{
              flex: 1, padding: "0.75rem",
              backgroundColor: submitting ? "var(--color-border)" : "var(--color-primary-fill)",
              color: "#fff", border: "none", borderRadius: "10px",
              fontWeight: 700, fontSize: "0.9375rem", fontFamily: "inherit",
              cursor: submitting ? "default" : "pointer",
              display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem",
            }}
          >
            {submitting && <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />}
            {submitting ? t("bookingFullConfirming") : t("bookingFullConfirm")}
          </button>
        </div>
        <BookingTerms />
      </Card>
    </Overlay>
  );
}

// ── Shared wrapper components ─────────────────────────────────

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
        zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center",
        padding: "1rem",
      }}
    >
      {children}
    </div>
  );
}

function Card({
  children,
  onClose,
  title,
}: {
  children: React.ReactNode;
  onClose:  () => void;
  title?:   string;
}) {
  const tc = useTranslations("common");
  const say = useSay();
  const heading = title ?? say("Κράτηση", "Booking"); // after sending there is no step to name
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box);
  useKeepFocus(box, children); // every step has other buttons
  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={(e) => e.stopPropagation()}
      style={{
        backgroundColor: "var(--color-bg-elevated)", borderRadius: "20px",
        width: "min(480px, 94vw)", maxHeight: "90vh", overflowY: "auto",
        boxShadow: "0 24px 64px rgba(0,0,0,0.2)", position: "relative",
      }}
    >
      <div data-stays-on-top
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "1.25rem 1.5rem", borderBottom: "1px solid var(--color-border)",
          position: "sticky", top: 0, backgroundColor: "var(--color-bg-elevated)", zIndex: 1,
        }}
      >
        <h2 style={{ fontWeight: 800, fontSize: "1.05rem", color: "var(--color-text)", margin: 0, letterSpacing: "-0.01em" }}>
          {heading}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={tc("close")}
          style={{
            background: "none", border: "none", cursor: "pointer",
            padding: "0.375rem", borderRadius: "8px", color: "var(--color-text-muted)", display: "flex",
          }}
        >
          <X size={20} />
        </button>
      </div>
      <div style={{ padding: "1.5rem" }}>
        {children}
      </div>
    </div>
  );
}
