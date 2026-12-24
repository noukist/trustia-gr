// =============================================================
// app/register/professional/page.tsx
// =============================================================
// Multi-step professional registration wizard for Trustia.gr.
// PRD Sections 4.4, 5, 49, 50.
//
// STEPS
//   1. Category     — "Τι δουλειά κάνεις;"
//   2. Booking Mode — "Πώς θέλεις να δέχεσαι κρατήσεις;"
//   3. Plan         — 3/6/12-month plan selection + trial banner
//   4. Profile      — name, phone, email, city, bio, price text
//   5. Terms        — GDPR checkboxes + submit
//
// DB flow on submit:
//   a) Verify auth.users session
//   b) register_professional() in the database saves the profile, the
//      free months and the referral together (migrations 023, 026)
//   c) Redirect to /dashboard?welcome=1 (no payment today)
//
// "Other" category: skips DB inserts, shows a thank-you card
// (admin is notified separately — PRD §4.5).
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import { OFFERS_TEXT, latestOffersAnswer, saveOffersAnswer } from "@/lib/consent";
import ObjectPicture from "@/components/three/ObjectPicture";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";
import { sendContactMessage } from "@/app/actions/send-contact-message";
import { CATEGORY_REQUEST_SUBJECT } from "@/lib/categories";
import { useCategories } from "@/components/CategoriesProvider";
import ToolboxProgress from "@/components/professional/ToolboxProgress";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter }  from "@/i18n/navigation";
import { useLocale }        from "next-intl";
import { useSearchParams }  from "next/navigation";
import {
  ChevronRight, ChevronLeft,
  Check, Phone, CalendarDays, CalendarRange,
  Star, Lock, Sparkles,
} from "lucide-react";

import { createClient }            from "@/lib/supabase/client";
import { usePlans } from "@/components/PlansProvider";
import { clearDraft, isMine, leaveForLogin, loadDraft, saveDraft, type RegistrationDraft } from "@/lib/registration-draft";
import { LICENCE_ISSUER_MAX, LICENCE_NUMBER_MAX, licenceRule } from "@/lib/licences";
import { describeChoice }          from "@/lib/area-choice";
import { pointOfPlace }            from "@/lib/areas";
import AreaPicker                  from "@/components/areas/AreaPicker";
import Button                      from "@/components/ui/Button";
import Input                       from "@/components/ui/Input";
import LocationAutocomplete, {
  type LocationResult,
}                                  from "@/components/ui/LocationAutocomplete";

// ── Types ──────────────────────────────────────────────────────

type Tier        = "light" | "trades" | "specialists";
type BookingMode = "contact" | "date" | "full";
type PlanId      = "monthly" | "semi" | "annual";

interface WizardData {
  // Step 1
  categoryId:    string;   // "" | id of a category | "other"
  categoryOther: string;   // description when categoryId === "other"
  // Step 2
  bookingMode:   BookingMode;
  // Step 3
  billingPlan:   PlanId;
  // Step 4
  firstName:     string;
  lastName:      string;
  phone:         string;
  email:         string;
  city:          string;   // displayName from LocationAutocomplete
  lat:           number | null;  // with lng: needed for the distance search
  lng:           number | null;
  areas:         string[];       // ids of lib/regions.ts, the places they serve
  bio:           string;
  priceText:     string;
  licenceNumber: string;   // only in the trades of lib/licences.ts
  licenceIssuer: string;
  // Step 5
  termsAccepted:    boolean;
  marketingConsent: boolean;
}

const INITIAL_DATA: WizardData = {
  categoryId:       "",
  categoryOther:    "",
  bookingMode:      "contact",   // default per spec
  billingPlan:      "annual",    // default: 12-month, pre-selected per spec
  firstName:        "",
  lastName:         "",
  phone:            "",
  email:            "",
  city:             "",
  lat:              null,
  lng:              null,
  areas:            [],
  bio:              "",
  priceText:        "",
  licenceNumber:    "",
  licenceIssuer:    "",
  termsAccepted:    false,
  marketingConsent: false,
};

const TOTAL_STEPS = 5;

// ── Category tier metadata ─────────────────────────────────────
const TIER_META: Record<Tier, { labelEl: string; labelEn: string }> = {
  light:       { labelEl: "Ελαφριές Υπηρεσίες", labelEn: "Light services" },
  trades:      { labelEl: "Τεχνικά & Ομορφιά", labelEn: "Trades and beauty" },
  specialists: { labelEl: "Ειδικοί", labelEn: "Specialists" },
};

// ── Booking mode options ───────────────────────────────────────
const BOOKING_MODES: {
  /** `picture`: a 3D object from public/img/objects, the same as on the homepage */
  id: BookingMode; picture: string; title: [string, string]; desc: [string, string]; note?: [string, string];
}[] = [
  {
    id:    "contact",
    picture: "phone",
    title: ["Μόνο Τηλέφωνο", "Phone only"],
    desc:  ["Οι πελάτες βλέπουν τα στοιχεία σας και σας καλούν.", "Customers see your details and call you."],
  },
  {
    id:    "date",
    picture: "calendar",
    title: ["Κράτηση Ημερομηνίας", "Date booking"],
    desc:  ["Οι πελάτες επιλέγουν ημερομηνία, εσείς επιβεβαιώνετε.", "Customers pick a date and you confirm it."],
  },
  {
    id:    "full",
    picture: "clock",
    title: ["Πλήρες Ημερολόγιο", "Full calendar"],
    desc:  ["Κατάλογος υπηρεσιών, τιμές, ωράριο.", "Your services, prices and hours."],
    note:  ["Χρειάζεται τουλάχιστον 1 υπηρεσία και τις ώρες σας", "Needs at least 1 service and your hours"],
  },
];

// ── Step titles for the progress indicator ─────────────────────
const STEP_LABELS: [string, string][] = [
  ["Κατηγορία", "Category"], ["Κράτηση", "Bookings"], ["Πλάνο", "Plan"], ["Προφίλ", "Profile"], ["Όροι", "Terms"],
];

/** One of the two licence fields is filled in without the other */
const licenceHalf = (d: WizardData) =>
  licenceRule(d.categoryId) !== undefined && !d.licenceNumber.trim() !== !d.licenceIssuer.trim();

// ── Format price helper ────────────────────────────────────────
function fmt(n: number) {
  return Number.isInteger(n) ? `€${n}` : `€${n.toFixed(2)}`;
}

// =============================================================
// STEP 1 — Category Selection
// =============================================================
function Step1({
  data,
  onChange,
}: {
  data: WizardData;
  onChange: (d: Partial<WizardData>) => void;
}) {
  const say = useSay();
  const categories = useCategories();
  // Categories pre-split by tier so the render stays clean
  const byTier = (tier: Tier) => categories.filter((c) => c.tier === tier);
  const [showOther, setShowOther] = useState(data.categoryId === "other");

  function selectCategory(id: string) {
    if (id === "other") {
      setShowOther(true);
      onChange({ categoryId: "other", categoryOther: data.categoryOther });
    } else {
      setShowOther(false);
      onChange({ categoryId: id, categoryOther: "" });
    }
  }

  return (
    <div>
      <h2 style={styles.stepTitle}>{say("Τι δουλειά κάνεις;", "What do you do?")}</h2>
      <p style={styles.stepSubtitle}>
        {say("Επίλεξε την κύρια κατηγορία υπηρεσιών σου.", "Choose your main service category.")}
      </p>

      {/* Three tier sections */}
      {(["light", "trades", "specialists"] as Tier[]).map((tier) => (
        <div key={tier} style={{ marginBottom: "1.5rem" }}>
          <p style={styles.tierLabel}>{say(TIER_META[tier].labelEl, TIER_META[tier].labelEn)}</p>

          {/* Responsive grid: 3 cols desktop, 2 cols mobile */}
          {/* pro-category-grid class provides the responsive 2→3 column breakpoint */}
          <div className="pro-category-grid" style={{ gap: "0.5rem" }}>
            {byTier(tier).map((cat) => {
              const isSelected = data.categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => selectCategory(cat.id)}
                  style={{
                    ...styles.categoryCard,
                    // a light tint, so that the teal pictures stay visible
                    backgroundColor: isSelected
                      ? "var(--color-primary-bg)"
                      : "var(--color-bg-elevated)",
                    borderColor: isSelected
                      ? "var(--color-primary)"
                      : "var(--color-border)",
                    color: isSelected ? "var(--color-primary-text)" : "var(--color-text)",
                  }}
                  aria-pressed={isSelected}
                >
                  <ObjectPicture name={cat.picture} size={64} />
                  <span
                    style={{
                      fontSize:   "0.8rem",
                      fontWeight: isSelected ? 700 : 500,
                      lineHeight: 1.3,
                      textAlign:  "center",
                      maxWidth:   "100%",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {say(cat.nameEl, cat.nameEn)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* "Other" option */}
      <button
        type="button"
        onClick={() => selectCategory("other")}
        style={{
          ...styles.categoryCard,
          width:           "100%",
          flexDirection:   "row",
          justifyContent:  "center",
          gap:             "0.5rem",
          backgroundColor: data.categoryId === "other" ? "var(--color-primary-bg)" : "var(--color-bg-elevated)",
          borderColor:     data.categoryId === "other" ? "var(--color-primary)" : "var(--color-border)",
          color:           data.categoryId === "other" ? "var(--color-primary-text)" : "var(--color-text-muted)",
          fontWeight:      500,
          fontSize:        "0.9rem",
        }}
      >
        <ObjectPicture name="home" size={40} />
        {say("Δεν βρίσκω την κατηγορία μου", "I can't find my category")}
      </button>

      {showOther && (
        <div style={{ marginTop: "0.875rem" }}>
          <textarea
            placeholder={say("Περίγραψε σύντομα τι δουλειά κάνεις (π.χ. «Τεχνικός κλιματιστικών ειδικευμένος σε ηλιακά»)…", "Describe your work in a few words (e.g. “Air conditioning technician, specialised in solar”)…")}
            value={data.categoryOther}
            onChange={(e) =>
              onChange({ categoryOther: e.target.value })
            }
            rows={3}
            style={styles.textarea}
          />
          <p
            style={{
              fontSize: "0.8125rem",
              color:    "var(--color-text-muted)",
              margin:   "0.375rem 0 0",
            }}
          >
            {say("Θα αξιολογήσουμε το αίτημά σου εντός 48 ωρών και θα σε ειδοποιήσουμε.", "We will look at your request within 48 hours and let you know.")}
          </p>
        </div>
      )}
    </div>
  );
}

// =============================================================
// STEP 2 — Booking Mode
// =============================================================
function Step2({
  data,
  onChange,
}: {
  data: WizardData;
  onChange: (d: Partial<WizardData>) => void;
}) {
  const say = useSay();
  return (
    <div>
      <h2 style={styles.stepTitle}>{say("Πώς θέλεις να δέχεσαι κρατήσεις;", "How do you want to take bookings?")}</h2>
      <p style={styles.stepSubtitle}>
        {say("Μπορείς να το αλλάξεις ανά πάσα στιγμή από τον πίνακα ελέγχου.", "You can change this at any time from your dashboard.")}
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
        {BOOKING_MODES.map((mode) => {
          const isSelected = data.bookingMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChange({ bookingMode: mode.id })}
              style={{
                display:         "flex",
                alignItems:      "flex-start",
                gap:             "1rem",
                padding:         "1rem 1.125rem",
                border:          `2px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                borderRadius:    "12px",
                backgroundColor: isSelected ? "var(--color-primary-bg)" : "var(--color-bg-elevated)",
                cursor:          "pointer",
                textAlign:       "left",
                width:           "100%",
                transition:      "border-color 0.15s, background-color 0.15s",
              }}
            >
              {/* Selection indicator */}
              <span
                style={{
                  width:           "20px",
                  height:          "20px",
                  borderRadius:    "50%",
                  border:          `2px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                  backgroundColor: isSelected ? "var(--color-primary-fill)" : "transparent",
                  flexShrink:      0,
                  display:         "flex",
                  alignItems:      "center",
                  justifyContent:  "center",
                  marginTop:       "1px",
                }}
              >
                {isSelected && <Check size={11} color="#fff" strokeWidth={3} />}
              </span>

              <div style={{ flexShrink: 0 }}><ObjectPicture name={mode.picture} size={56} /></div>

              <div style={{ flex: 1 }}>
                <p
                  style={{
                    margin:     0,
                    fontWeight: 700,
                    fontSize:   "0.9375rem",
                    color:      "var(--color-text)",
                  }}
                >
                  {say(...mode.title)}
                </p>
                <p
                  style={{
                    margin:   "0.25rem 0 0",
                    fontSize: "0.875rem",
                    color:    "var(--color-text-muted)",
                  }}
                >
                  {say(...mode.desc)}
                </p>
                {mode.note && (
                  <p
                    style={{
                      margin:          "0.375rem 0 0",
                      fontSize:        "0.775rem",
                      color:           "var(--color-accent-text)",
                      backgroundColor: "var(--color-accent-bg)",
                      display:         "inline-block",
                      padding:         "0.15rem 0.5rem",
                      borderRadius:    "6px",
                      fontWeight:      500,
                    }}
                  >
                    {say(...mode.note)}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================
// STEP 3 — Pricing & Plan Selection
// =============================================================
function Step3({
  data,
  tier,
  onChange,
}: {
  data:     WizardData;
  tier:     Tier;
  onChange: (d: Partial<WizardData>) => void;
}) {
  const say = useSay();
  const plans = usePlans();
  return (
    <div>
      <h2 style={styles.stepTitle}>{say("Επίλεξε πλάνο συνδρομής", "Choose a subscription plan")}</h2>

      {/* Tier badge */}
      <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
        {say("Κατηγορία σου:", "Your category:")}{" "}
        <strong style={{ color: "var(--color-primary-text)" }}>
          {say(TIER_META[tier].labelEl, TIER_META[tier].labelEn)}
        </strong>
        {" · "}
        <span
          style={{
            backgroundColor: "var(--color-accent-bg)",
            color:           "var(--color-accent-text)",
            padding:         "0.1rem 0.5rem",
            borderRadius:    "6px",
            fontSize:        "0.8rem",
            fontWeight:      600,
          }}
        >
          {say("Τιμή Γνωριμίας ★", "Introductory price ★")}
        </span>
      </p>

      {/* Free trial banner */}
      <div
        style={{
          background:    "linear-gradient(135deg, var(--color-primary-dark), var(--color-primary-fill))",
          borderRadius:  "12px",
          padding:       "1rem 1.25rem",
          marginBottom:  "1.5rem",
          color:         "#fff",
          display:       "flex",
          alignItems:    "center",
          gap:           "0.75rem",
        }}
      >
        <Sparkles size={22} style={{ flexShrink: 0 }} />
        <div>
          <p style={{ margin: 0, fontWeight: 700, fontSize: "0.9375rem" }}>
            {say("6 μήνες ΔΩΡΕΑΝ, 12 για τους πρώτους 150. Ξεκινήστε χωρίς πληρωμή!", "6 months FREE, 12 for the first 150. Start without paying!")}
          </p>
          <p style={{ margin: "0.2rem 0 0", fontSize: "0.8rem", opacity: 0.85 }}>
            {say("Επιλέξτε το πλάνο που θέλετε μετά τη δωρεάν περίοδο.", "Choose the plan you want after the free period.")}
          </p>
        </div>
      </div>

      {/* Plan cards — horizontal scroll on mobile */}
      <div style={styles.planGrid}>
        {plans.map((plan) => {
          const isSelected  = data.billingPlan === plan.id;
          const isAnnual    = plan.id === "annual";
          const total       = plan.total[tier];
          const perMo       = plan.perMonth[tier];

          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => onChange({ billingPlan: plan.id })}
              style={{
                position:        "relative",
                display:         "flex",
                flexDirection:   "column",
                alignItems:      "center",
                textAlign:       "center",
                gap:             "0.5rem",
                padding:         isAnnual ? "1.5rem 1rem 1.25rem" : "1.25rem 1rem",
                border:          `2px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                borderRadius:    "14px",
                backgroundColor: isSelected
                  ? "var(--color-primary-bg)"
                  : isAnnual
                    ? "color-mix(in srgb, var(--color-primary) 3%, var(--color-bg-elevated))"
                    : "var(--color-bg-elevated)",
                cursor:          "pointer",
                flex:            "1 1 0",
                minWidth:        "120px",
                transition:      "border-color 0.15s, background-color 0.15s",
                boxShadow:       isSelected ? "0 0 0 3px var(--color-primary-bg)" : "none",
              }}
            >
              {/* "Δημοφιλέστερο" ribbon for annual */}
              {isAnnual && (
                <span
                  style={{
                    position:        "absolute",
                    top:             "-1px",
                    left:            "50%",
                    transform:       "translateX(-50%)",
                    backgroundColor: "var(--color-accent)",
                    color:           "var(--color-on-accent)",
                    fontSize:        "0.7rem",
                    fontWeight:      700,
                    padding:         "0.2rem 0.7rem",
                    borderRadius:    "0 0 8px 8px",
                    whiteSpace:      "nowrap",
                  }}
                >
                  {say("Δημοφιλέστερο", "Most popular")}
                </span>
              )}

              {/* Duration */}
              <p
                style={{
                  margin:     0,
                  fontWeight: 700,
                  fontSize:   "1rem",
                  color:      isSelected ? "var(--color-primary-text)" : "var(--color-text)",
                  marginTop:  isAnnual ? "0.5rem" : 0,
                }}
              >
                {say(plan.labelEl, `${plan.months} months`)}
              </p>

              {/* Total price */}
              <p style={{ margin: 0, fontSize: "1.5rem", fontWeight: 800, color: "var(--color-text)" }}>
                {fmt(total)}
              </p>

              {/* Per-month equivalent */}
              <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                {fmt(perMo)} {say("/ μήνα", "/ month")}
              </p>

              {/* Lock badge for annual */}
              {isAnnual && (
                <span
                  style={{
                    display:         "inline-flex",
                    alignItems:      "center",
                    gap:             "0.25rem",
                    backgroundColor: "var(--color-primary-bg)",
                    color:           "var(--color-primary-text)",
                    fontSize:        "0.7rem",
                    fontWeight:      600,
                    padding:         "0.2rem 0.5rem",
                    borderRadius:    "6px",
                    marginTop:       "0.25rem",
                  }}
                >
                  <Lock size={10} />
                  {say("Κλείδωμα Τιμής Γνωριμίας", "Introductory price locked in")}
                </span>
              )}

              {/* Selected indicator */}
              {isSelected && (
                <span
                  style={{
                    position:        "absolute",
                    top:             "0.5rem",
                    right:           "0.5rem",
                    width:           "20px",
                    height:          "20px",
                    borderRadius:    "50%",
                    backgroundColor: "var(--color-primary-fill)",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                  }}
                >
                  <Check size={11} color="#fff" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p style={{ margin: "1rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)", textAlign: "center" }}>
        {say("Οι τιμές περιλαμβάνουν ΦΠΑ.", "Prices include VAT.")}
      </p>

      {/* Founding note */}
      <p
        style={{
          marginTop: "1rem",
          fontSize:  "0.8125rem",
          color:     "var(--color-text-muted)",
          textAlign: "center",
        }}
      >
        <Star size={12} style={{ verticalAlign: "middle", marginRight: "4px", color: "var(--color-accent-text)" }} />
        {say("Οι πρώτοι 50 επαγγελματίες κλειδώνουν αυτή την τιμή για πάντα", "The first 50 professionals keep this price for ever")}
      </p>
    </div>
  );
}

// =============================================================
// STEP 4 — Profile Details
// =============================================================
function Step4({
  data,
  onChange,
}: {
  data:     WizardData;
  onChange: (d: Partial<WizardData>) => void;
}) {
  const say = useSay();
  const locale = useLocale();
  const BIO_MAX = 500;
  const base = useMemo(() => ({ city: data.city, lat: data.lat, lng: data.lng }), [data.city, data.lat, data.lng]);
  const licence = licenceRule(data.categoryId);

  function handleLocationSelect(loc: LocationResult) {
    onChange({ city: loc.displayName, lat: loc.lat, lng: loc.lng });
  }

  return (
    <div>
      <h2 style={styles.stepTitle}>{say("Στοιχεία προφίλ", "Profile details")}</h2>
      <p style={styles.stepSubtitle}>
        {say("Αυτά θα εμφανίζονται στο προφίλ σου για τους πελάτες.", "Customers will see these on your profile.")}
      </p>

      {/* Name row */}
      <div style={styles.fieldRow}>
        <Input
          label={say("Όνομα *", "First name *")}
          placeholder={say("Νίκος", "Nikos")}
          value={data.firstName}
          onChange={(e) => onChange({ firstName: e.target.value })}
          autoComplete="given-name"
        />
        <Input
          label={say("Επώνυμο *", "Last name *")}
          placeholder={say("Παπαδόπουλος", "Papadopoulos")}
          value={data.lastName}
          onChange={(e) => onChange({ lastName: e.target.value })}
          autoComplete="family-name"
        />
      </div>

      {/* Phone + Email */}
      <div style={{ ...styles.fieldRow, marginTop: "0.875rem" }}>
        <Input
          label={say("Τηλέφωνο *", "Phone *")}
          placeholder="69XXXXXXXX"
          type="tel"
          value={data.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
          autoComplete="tel"
          inputMode="tel"
        />
        <Input
          label="Email *"
          placeholder="nikos@example.com"
          type="email"
          value={data.email}
          onChange={(e) => onChange({ email: e.target.value })}
          autoComplete="email"
        />
      </div>

      {/* City — LocationAutocomplete */}
      <div style={{ marginTop: "0.875rem" }}>
        <label className="ui-field-label">{say("Πόλη / Περιοχή *", "City / Area *")}</label>
        <div style={{ marginTop: "0.375rem" }}>
          <LocationAutocomplete
            placeholder={say("π.χ. Θεσσαλονίκη", "e.g. Thessaloniki")}
            defaultValue={data.city}
            onSelect={handleLocationSelect}
            // Without a pick from the list the typed place counts. Otherwise nobody
            // could finish the registration while the suggestions are unavailable.
            // Our own list may know where it is.
            onTextChange={(text) => onChange({ city: text, lat: null, lng: null, ...pointOfPlace(text) })}
          />
        </div>
      </div>

      {/* Areas served: optional, can be changed later in the dashboard */}
      <fieldset style={{ margin: "1.25rem 0 0", padding: "1rem", border: "1.5px solid var(--color-border)", borderRadius: "12px", minWidth: 0 }}>
        <legend style={{ padding: "0 0.375rem", fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
          {say("Πού πηγαίνεις για δουλειά; (προαιρετικό)", "Where do you go for work? (optional)")}
        </legend>
        <p style={{ margin: "0 0 0.875rem", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
          {say("Αν δεν διαλέξεις, σε βρίσκουν έως 60 χλμ. από την πόλη σου. Το αλλάζεις όποτε θέλεις.", "If you choose nothing, customers find you up to 60 km from your city. You can change it any time.")}
        </p>
        <AreaPicker short chosen={new Set(data.areas)} onChange={(next) => onChange({ areas: [...next] })} base={base} />
        {data.areas.length > 0 && (
          <p aria-live="polite" style={{ margin: "0.875rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary-text)" }}>
            {describeChoice(new Set(data.areas), locale)}
          </p>
        )}
      </fieldset>

      {/* Licence — only in the trades that need one. Not required: the
          profile then says that none was declared. */}
      {licence && (
        <fieldset style={{ margin: "1.25rem 0 0", padding: "1rem", border: "1.5px solid var(--color-border)", borderRadius: "12px", minWidth: 0 }}>
          <legend style={{ padding: "0 0.375rem", fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
            {say(licence.el, licence.en)}
          </legend>
          <p style={{ margin: "0 0 0.875rem", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
            {say(
              "Το προφίλ σου θα γράφει αν δήλωσες άδεια και αν την ελέγξαμε. Ο αριθμός δεν φαίνεται στους πελάτες. Αν δεν την έχεις τώρα, τη συμπληρώνεις αργότερα από τον πίνακα ελέγχου.",
              "Your profile will say whether you declared a licence and whether we checked it. Customers do not see the number. If you don't have it now, add it later from your dashboard.",
            )}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: "0.75rem" }}>
            <Input id="licence-number" label={say("Αριθμός", "Number")} value={data.licenceNumber} maxLength={LICENCE_NUMBER_MAX}
              onChange={(e) => onChange({ licenceNumber: e.target.value })} />
            <Input id="licence-issuer" label={say("Ποιος την έδωσε", "Issued by")} placeholder={say(licence.issuerEl, licence.issuerEn)} value={data.licenceIssuer} maxLength={LICENCE_ISSUER_MAX}
              onChange={(e) => onChange({ licenceIssuer: e.target.value })} />
          </div>
          {licenceHalf(data) && (
            <p style={{ margin: "0.625rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
              {say("Συμπλήρωσε και τα δύο, ή άφησέ τα κενά.", "Fill in both, or leave both empty.")}
            </p>
          )}
        </fieldset>
      )}

      {/* Price text (optional) */}
      <div style={{ marginTop: "0.875rem" }}>
        <Input
          label={say("Τιμή (προαιρετικό)", "Price (optional)")}
          placeholder={say("Από €30/ώρα", "From €30/hour")}
          value={data.priceText}
          onChange={(e) => onChange({ priceText: e.target.value })}
        />
      </div>

      {/* Bio textarea */}
      <div style={{ marginTop: "0.875rem" }} className="ui-field">
        <label className="ui-field-label">
          {say("Βιογραφικό (προαιρετικό)", "About you (optional)")}
        </label>
        <textarea
          placeholder={say("Λίγα λόγια για σένα, την εμπειρία σου και τις υπηρεσίες που προσφέρεις…", "A few words about you, your experience and the services you offer…")}
          value={data.bio}
          maxLength={BIO_MAX}
          rows={4}
          onChange={(e) => onChange({ bio: e.target.value })}
          style={styles.textarea}
        />
        <p
          style={{
            fontSize:  "0.775rem",
            color:     data.bio.length >= BIO_MAX * 0.9
              ? "var(--color-warning-text)"
              : "var(--color-text-muted)",
            textAlign: "right",
            margin:    "0.25rem 0 0",
          }}
        >
          {data.bio.length}/{BIO_MAX}
        </p>
      </div>
    </div>
  );
}

// =============================================================
// STEP 5 — Terms & Submit
// =============================================================
function Step5({
  data,
  onChange,
  submitError,
}: {
  data:        WizardData;
  onChange:    (d: Partial<WizardData>) => void;
  submitError: string | null;
}) {
  const say = useSay();
  const locale = useLocale();
  // Find the selected category and plan for the summary
  const category = useCategories().find((c) => c.id === data.categoryId);
  const plan     = usePlans().find((p) => p.id === data.billingPlan);
  const tier     = category?.tier ?? "trades";
  const modeMeta = BOOKING_MODES.find((m) => m.id === data.bookingMode);

  return (
    <div>
      <h2 style={styles.stepTitle}>{say("Επισκόπηση & Αποδοχή", "Review and accept")}</h2>

      {/* Summary card */}
      <div
        style={{
          border:       "1.5px solid var(--color-border)",
          borderRadius: "12px",
          padding:      "1.125rem",
          marginBottom: "1.5rem",
          fontSize:     "0.875rem",
        }}
      >
        <SummaryRow label={say("Κατηγορία", "Category")}>
          {category ? <WithPicture name={category.picture}>{say(category.nameEl, category.nameEn)}</WithPicture> : data.categoryOther}
        </SummaryRow>
        <SummaryRow label={say("Κράτηση", "Bookings")}>
          {modeMeta && <WithPicture name={modeMeta.picture}>{say(...modeMeta.title)}</WithPicture>}
        </SummaryRow>
        <SummaryRow label={say("Πλάνο", "Plan")}>
          {plan && say(plan.labelEl, `${plan.months} months`)} —{" "}
          {plan ? fmt(plan.total[tier]) : "—"} {say("με ΦΠΑ (μετά τη δωρεάν περίοδο)", "VAT included (after the free period)")}
        </SummaryRow>
        <SummaryRow label={say("Όνομα", "Name")}>
          {data.firstName} {data.lastName}
        </SummaryRow>
        <SummaryRow label={say("Τηλέφωνο", "Phone")}>{data.phone}</SummaryRow>
        <SummaryRow label={say("Πόλη", "City")}>{data.city}</SummaryRow>
        {data.areas.length > 0 && <SummaryRow label={say("Περιοχές", "Areas")}>{describeChoice(new Set(data.areas), locale)}</SummaryRow>}
        {licenceRule(data.categoryId) && (
          <SummaryRow label={say("Άδεια", "Licence")}>
            {data.licenceNumber.trim() || say("Δεν δηλώθηκε", "Not declared")}
          </SummaryRow>
        )}

        {/* Trial reminder */}
        <div
          style={{
            marginTop:       "0.875rem",
            padding:         "0.625rem 0.875rem",
            backgroundColor: "var(--color-primary-bg)",
            borderRadius:    "8px",
            color:           "var(--color-primary-text)",
            fontSize:        "0.8rem",
            fontWeight:      500,
          }}
        >
          {say("Οι πρώτοι 6 μήνες είναι ΔΩΡΕΑΝ (12 για τους πρώτους 150). Δεν απαιτείται πληρωμή σήμερα.", "The first 6 months are FREE (12 for the first 150). No payment is needed today.")}
        </div>
      </div>

      {/* GDPR checkbox — required */}
      <label style={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={data.termsAccepted}
          onChange={(e) => onChange({ termsAccepted: e.target.checked })}
          style={{ width: "16px", height: "16px", flexShrink: 0, marginTop: "2px" }}
        />
        <span>
          {say("Αποδέχομαι τους", "I accept the")}{" "}
          <Link href="/terms" target="_blank" style={styles.link}>{say("Όρους Χρήσης", "Terms of Use")}</Link>
          {" "}{say("και τη", "and the")}{" "}
          <Link href="/terms" target="_blank" style={styles.link}>
            {say("Συμφωνία Συνδρομής", "Subscription Agreement")}
          </Link>
          {" "}
          <span style={{ color: "var(--color-danger-text)" }}>*</span>
        </span>
      </label>

      {/* Marketing checkbox — optional */}
      <label style={{ ...styles.checkboxLabel, marginTop: "0.875rem" }}>
        <input
          type="checkbox"
          checked={data.marketingConsent}
          onChange={(e) => onChange({ marketingConsent: e.target.checked })}
          style={{ width: "16px", height: "16px", flexShrink: 0, marginTop: "2px" }}
        />
        <span style={{ color: "var(--color-text-muted)" }}>
          {say(OFFERS_TEXT.el, OFFERS_TEXT.en)}
        </span>
      </label>

      {/* Error display */}
      {submitError && (
        <p
          role="alert"
          style={{
            marginTop:    "1rem",
            padding:      "0.75rem",
            borderRadius: "8px",
            backgroundColor: "var(--color-danger-bg)",
            color:        "var(--color-danger-text)",
            fontSize:     "0.875rem",
          }}
        >
          {submitError}
        </p>
      )}
    </div>
  );
}

// ── Small helpers ──────────────────────────────────────────────
function SummaryRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        display:       "flex",
        justifyContent:"space-between",
        gap:           "1rem",
        padding:       "0.4rem 0",
        borderBottom:  "1px solid var(--color-bg-light)",
      }}
    >
      <span style={{ color: "var(--color-text-muted)", flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: "right" }}>{children}</span>
    </div>
  );
}

// ── A picture in front of a word, in the summary ──────────────
function WithPicture({ name, children }: { name?: string; children: React.ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "0.375rem" }}>
      {name && <ObjectPicture name={name} size={32} />}
      {children}
    </span>
  );
}

// ── Thank-you screen for "other" category ─────────────────────
function ThankYouOther() {
  const say = useSay();
  const router = useRouter();
  return (
    <div style={{ ...styles.card, textAlign: "center", paddingBlock: "3rem" }}>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}><ObjectPicture name="phone" size={120} /></div>
      <h2 style={{ fontSize: "1.375rem", fontWeight: 700, marginBottom: "0.75rem" }}>
        {say("Λάβαμε το αίτημά σου!", "We have your request!")}
      </h2>
      <p style={{ color: "var(--color-text-muted)", maxWidth: "380px", margin: "0 auto 2rem" }}>
        {say(
          "Θα αξιολογήσουμε την κατηγορία σου και θα επικοινωνήσουμε μαζί σου εντός 48 ωρών.",
          "We will look at your category and contact you within 48 hours.",
        )}
      </p>
      <Button variant="primary" href="/">{say("Επιστροφή στην Αρχική", "Back to the homepage")}</Button>
    </div>
  );
}

// =============================================================
// MAIN COMPONENT
// =============================================================
export default function ProfessionalRegistrationPage() {
  const say = useSay();
  const router       = useRouter();
  const locale       = useLocale();
  const supabase     = createClient();
  const searchParams = useSearchParams();

  // ?ref= captures the referrer's slug so we can record the referral after sign-up
  const [refSlug, setRefSlug] = useState(searchParams.get("ref"));

  const categories   = useCategories();
  const plans        = usePlans();
  const [step,         setStep]         = useState(1);
  const [data,         setData]         = useState<WizardData>(() => ({
    ...INITIAL_DATA,
    // ?plan= and ?category= come from the price pages; anything unknown is ignored
    billingPlan: plans.find((p) => p.id === searchParams.get("plan"))?.id ?? INITIAL_DATA.billingPlan,
    categoryId:  categories.find((c) => c.id === searchParams.get("category"))?.id ?? INITIAL_DATA.categoryId,
  }));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError,  setSubmitError]  = useState<string | null>(null);
  const [thankYou,     setThankYou]     = useState(false);

  // Signed in? null until we know
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [restored, setRestored] = useState(false);
  /** Something was answered on this visit, so there is something to keep */
  const touched = useRef(false);
  /** When the last answer was given, and by which account */
  const answeredAt = useRef(0);
  const owner      = useRef<string | null>(null);
  /** Answers on this device that may belong to somebody else: we ask first */
  const [found, setFound] = useState<RegistrationDraft<WizardData> | null>(null);

  function restore(draft: RegistrationDraft<WizardData>) {
    // A category or plan in the address was chosen just now, so it wins
    // over the kept one, and the person sees the steps from the start
    const known    = (id?: string) => id === "other" || categories.some((c) => c.id === id);
    const category = data.categoryId || (known(draft.data.categoryId) ? draft.data.categoryId! : "");
    const plan     = searchParams.get("plan") ? data.billingPlan : draft.data.billingPlan ?? data.billingPlan;
    const same     = category !== "" && category === draft.data.categoryId && plan === draft.data.billingPlan;
    touched.current    = true;
    answeredAt.current = draft.savedAt;
    setData((prev) => ({ ...INITIAL_DATA, ...draft.data, email: draft.data.email || prev.email, categoryId: category, billingPlan: plan }));
    setStep(same ? Math.min(Math.max(1, draft.step), TOTAL_STEPS) : 1);
    setRefSlug((now) => now ?? draft.ref);
    setFound(null);
    setRestored(true);
  }

  // ── Answers of an earlier visit, and the email of the account ──
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setSignedIn(user !== null);
      const draft = touched.current ? null : loadDraft<WizardData>();
      owner.current = user?.id ?? null;
      const mine = draft && isMine(draft, owner.current);
      if (mine === "yes") restore(draft!);
      else if (mine === "ask") setFound(draft);
      else if (mine === "no") clearDraft();
      if (user?.email) {
        setData((prev) =>
          prev.email ? prev : { ...prev, email: user.email! },
        );
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Keep the answers on this device (lib/registration-draft.ts) ──
  useEffect(() => {
    if (touched.current) saveDraft({ data, step, ref: refSlug, owner: owner.current, savedAt: answeredAt.current });
  }, [data, step, refSlug]);

  /** The registration is done, or the person wants an empty form */
  function forgetAnswers() {
    touched.current = false;
    clearDraft();
  }

  function startOver() {
    forgetAnswers();
    setData((prev) => ({ ...INITIAL_DATA, email: signedIn ? prev.email : "" }));
    setStep(1);
    setRestored(false);
    setFound(null);
  }

  // ── Partial data update helper ────────────────────────────
  function update(partial: Partial<WizardData>) {
    touched.current    = true;
    answeredAt.current = Date.now();
    setFound(null);
    setData((prev) => ({ ...prev, ...partial }));
  }

  // ── Step validation ───────────────────────────────────────
  function isStepValid(s: number): boolean {
    switch (s) {
      case 1:
        return (
          data.categoryId !== "" &&
          (data.categoryId !== "other" || data.categoryOther.trim() !== "")
        );
      case 2: return true; // always has a default
      case 3: return true; // always has a default
      case 4:
        return (
          data.firstName.trim() !== "" &&
          data.lastName.trim()  !== "" &&
          data.phone.trim()     !== "" &&
          data.city.trim()      !== "" &&
          !licenceHalf(data)
        );
      case 5: return data.termsAccepted;
      default: return false;
    }
  }

  // ── Navigation ────────────────────────────────────────────
  function goNext() {
    if (step < TOTAL_STEPS && isStepValid(step)) {
      setStep((s) => s + 1);
      setSubmitError(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function goBack() {
    if (step > 1) {
      setStep((s) => s - 1);
      setSubmitError(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // ── Submit ────────────────────────────────────────────────
  async function handleSubmit() {
    if (!isStepValid(5) || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    // 1. Verify session
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      // The answers wait on this device. Not through the router's language, as in the sign-in page
      const back = `${locale === "en" ? "/en" : ""}/register/professional`;
      leaveForLogin();
      router.push(`/login?next=${encodeURIComponent(back)}`);
      return;
    }

    // 2. "Other" category: no profile yet. The request is kept for the
    // admin tab "Κατηγορίες", and we thank only once it is really saved.
    if (data.categoryId === "other") {
      const sent = await sendContactMessage({
        name:    `${data.firstName} ${data.lastName}`,
        email:   data.email.trim() || user.email || "",
        subject: CATEGORY_REQUEST_SUBJECT,
        message: `${data.categoryOther.trim()}\n${data.city}, ${data.phone.trim()}`,
        locale,
      }).catch(() => ({ ok: false }));
      if (sent.ok) { forgetAnswers(); setThankYou(true); }
      else setSubmitError(say("Το αίτημά σου δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.", "Your request was not sent. Please try again in a while."));
      setIsSubmitting(false);
      return;
    }

    try {
      const category = categories.find((c) => c.id === data.categoryId)!;
      const tier     = category.tier as Tier;
      const plan     = plans.find((p) => p.id === data.billingPlan)!;

      // 3. Profile, free period and referral are saved together in the
      // database (register_professional, migration 023): all or nothing,
      // so a failure never leaves a half-made account. The database sets
      // the status, the dates and the price; the price shown here is sent
      // along only so that it can refuse if the two ever differ.
      const { error: regError } = await supabase.rpc("register_professional", {
        p_first_name:     data.firstName.trim(),
        p_last_name:      data.lastName.trim(),
        p_phone:          data.phone.trim(),
        p_email:          data.email.trim() || user.email || "",
        p_category_id:    data.categoryId,
        p_booking_mode:   data.bookingMode,
        p_billing_plan:   data.billingPlan,
        p_expected_total: plan.total[tier],
        p_city:           data.city.trim(),
        p_lat:            data.lat,
        p_lng:            data.lng,
        p_bio:            data.bio.trim() || null,
        p_price_text:     data.priceText.trim() || null,
        p_ref_slug:       refSlug,
      });

      if (regError) {
        console.error("[register] register_professional error:", regError.message);
        if (regError.message === "price_changed") {
          router.refresh(); // brings the new prices, what was typed stays
          throw new Error(say("Η τιμή μόλις άλλαξε. Δες τη νέα πιο πάνω και πάτα ξανά.", "The price has just changed. See the new one above and press again."));
        }
        // 23505 = this account already has a professional profile
        throw new Error(regError.code === "23505"
          ? say("Φαίνεται ότι έχεις ήδη λογαριασμό επαγγελματία.", "It looks like you already have a professional account.")
          : say("Σφάλμα εγγραφής. Παρακαλώ δοκιμάστε ξανά.", "Registration failed. Please try again."));
      }

      forgetAnswers(); // the profile exists now

      // 4. News and offers. An empty box counts as a no only for someone who
      // has never answered, so an earlier yes is not undone here. The account
      // is ready either way.
      if (data.marketingConsent || (await latestOffersAnswer(supabase, user.id)) === null) {
        await saveOffersAnswer(supabase, data.marketingConsent, "register_professional", locale);
      }

      // 5. Licence, in the trades that need one. The account exists already,
      // so a failure must not look like a failed registration: the dashboard
      // shows that no licence is declared and has the same two fields.
      if (licenceRule(data.categoryId) && data.licenceNumber.trim()) {
        const { error: licenceError } = await supabase.rpc("declare_licence", {
          p_number: data.licenceNumber.trim(),
          p_issuer: data.licenceIssuer.trim(),
        });
        if (licenceError) console.error("[register] licence not saved:", licenceError.message);
      }

      // 6. The areas they serve. Like the licence: the account exists already,
      // and the dashboard has the same list if this fails.
      if (data.areas.length > 0) {
        const { data: me } = await supabase.from("professionals").select("id").eq("user_id", user.id).single();
        const { error: areasError } = await supabase.from("professional_areas")
          .insert(data.areas.map((area_id) => ({ professional_id: me?.id, area_id })));
        if (areasError) console.error("[register] areas not saved:", areasError.message);
      }

      // 7. The first months are free (migration 026), so there is no payment step.
      // The plan is paid later from the dashboard.
      void sendWaitingEmails().catch(() => {}); // the welcome that the database just wrote (043)
      router.push("/dashboard?welcome=1");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : say("Σφάλμα εγγραφής. Παρακαλώ δοκιμάστε ξανά.", "Registration failed. Please try again.");
      setSubmitError(message);
      setIsSubmitting(false);
    }
  }

  // ── Derive tier from selected category ────────────────────
  const selectedTier: Tier =
    (categories.find((c) => c.id === data.categoryId)?.tier as Tier) ?? "trades";

  // ── Render: "other" thank-you screen ─────────────────────
  if (thankYou) return <ThankYouOther />;

  // ── Render: wizard ────────────────────────────────────────
  return (
    <div
      style={{
        minHeight:       "100vh",
        backgroundColor: "var(--color-bg-light)",
        padding:         "2rem 1rem 4rem",
      }}
    >
      {/* Responsive overrides — category grid: 2-col on mobile, 3-col on wider */}
      <style>{`
        .pro-category-grid {
          display: grid;
          /* two in a row, one when the letters are very large */
          grid-template-columns: repeat(auto-fill, minmax(min(100%, max(45%, 6.5rem)), 1fr));
          gap: 0.5rem;
        }
        @media (min-width: 480px) {
          .pro-category-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
      `}</style>
      <div style={{ maxWidth: "680px", margin: "0 auto" }}>

        {/* ── Toolbox: one tool per finished step ── */}
        <ToolboxProgress done={step - 1} />

        {/* ── Header ── */}
        <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
          <h1
            style={{
              fontSize:        "0.8rem",
              fontWeight:      700,
              letterSpacing:   "0.08em",
              textTransform:   "uppercase",
              color:           "var(--color-primary-text)",
              margin:          "0 0 0.375rem",
            }}
          >
            {say("Εγγραφή Επαγγελματία", "Professional registration")}
          </h1>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
            {say("Βήμα", "Step")} {step} {say("από", "of")} {TOTAL_STEPS} — {say(...STEP_LABELS[step - 1])}
          </p>
        </div>

        {/* ── Progress bar ── */}
        <div
          style={{
            height:          "4px",
            backgroundColor: "var(--color-border)",
            borderRadius:    "999px",
            marginBottom:    "2rem",
            overflow:        "hidden",
          }}
        >
          <div
            style={{
              height:          "100%",
              width:           `${(step / TOTAL_STEPS) * 100}%`,
              backgroundColor: "var(--color-primary-fill)",
              borderRadius:    "999px",
              transition:      "width 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
            }}
          />
        </div>

        {/* ── Step dots ── */}
        <div
          style={{
            display:        "flex",
            justifyContent: "space-between",
            flexWrap:       "wrap", // very large letters: the steps take two lines
            gap:            "0.5rem 0.25rem",
            marginBottom:   "1.75rem",
            padding:        "0 0.25rem",
          }}
        >
          {STEP_LABELS.map((names, i) => {
            const label    = say(...names);
            const n         = i + 1;
            const isDone    = n < step;
            const isCurrent = n === step;
            return (
              <div
                key={n}
                style={{
                  display:       "flex",
                  flexDirection: "column",
                  alignItems:    "center",
                  gap:           "0.375rem",
                }}
              >
                <span
                  style={{
                    width:           "28px",
                    height:          "28px",
                    borderRadius:    "50%",
                    backgroundColor: isDone
                      ? "var(--color-primary-fill)"
                      : isCurrent
                        ? "var(--color-primary-fill)"
                        : "var(--color-border)",
                    color:           isDone || isCurrent ? "#fff" : "var(--color-text-muted)",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                    fontSize:        "0.75rem",
                    fontWeight:      700,
                    transition:      "background-color 0.25s",
                  }}
                >
                  {isDone ? <Check size={13} strokeWidth={3} /> : n}
                </span>
                <span
                  style={{
                    fontSize:  "0.65rem",
                    fontWeight: isCurrent ? 600 : 400,
                    color:     isCurrent ? "var(--color-primary-text)" : "var(--color-text-muted)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>

        {/* ── Say early that an account is needed, and that nothing gets lost ── */}
        {(found || restored || signedIn === false) && (
          <div role="status" style={styles.notice}>
            {/* No name here: it may be somebody else's */}
            {found && (
              <p style={{ margin: 0 }}>
                {say("Σε αυτή τη συσκευή υπάρχει μια εγγραφή που δεν τελείωσε. Είναι δική σου;", "There is an unfinished registration on this device. Is it yours?")}{" "}
                <button type="button" onClick={() => restore(found)} style={styles.noticeButton}>{say("Ναι, συνέχισέ την", "Yes, continue it")}</button>{" "}
                <button type="button" onClick={startOver} style={styles.noticeButton}>{say("Όχι, σβήσ’ την", "No, delete it")}</button>
              </p>
            )}
            {restored && (
              <p style={{ margin: 0 }}>
                {say("Κρατήσαμε τις απαντήσεις σου.", "We kept your answers.")}{" "}
                <button type="button" onClick={startOver} style={styles.noticeButton}>{say("Ξεκίνα από την αρχή", "Start over")}</button>
              </p>
            )}
            {signedIn === false && (
              <p style={{ margin: 0 }}>
                {say(
                  "Στο τέλος θα χρειαστείς έναν δωρεάν λογαριασμό. Οι απαντήσεις σου μένουν σε αυτή τη συσκευή για 24 ώρες, οπότε δεν θα τις ξαναγράψεις.",
                  "At the end you will need a free account. Your answers stay on this device for 24 hours, so you will not write them again.",
                )}
              </p>
            )}
          </div>
        )}

        {/* ── Main card ── */}
        <div style={styles.card}>
          {step === 1 && <Step1 data={data} onChange={update} />}
          {step === 2 && <Step2 data={data} onChange={update} />}
          {step === 3 && (
            <Step3 data={data} tier={selectedTier} onChange={update} />
          )}
          {step === 4 && <Step4 data={data} onChange={update} />}
          {step === 5 && (
            <Step5 data={data} onChange={update} submitError={submitError} />
          )}

          {/* ── Navigation row ── */}
          <div
            style={{
              display:         "flex",
              justifyContent:  step === 1 ? "flex-end" : "space-between",
              alignItems:      "center",
              marginTop:       "2rem",
              paddingTop:      "1.25rem",
              borderTop:       "1px solid var(--color-border)",
            }}
          >
            {step > 1 && (
              <Button
                variant="ghost"
                size="md"
                icon={ChevronLeft}
                onClick={goBack}
              >
                {say("Πίσω", "Back")}
              </Button>
            )}

            {step < TOTAL_STEPS ? (
              <Button
                variant="primary"
                size="md"
                icon={ChevronRight}
                iconPosition="right"
                disabled={!isStepValid(step)}
                onClick={goNext}
              >
                {say("Επόμενο", "Next")}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                loading={isSubmitting}
                disabled={!isStepValid(5) || isSubmitting}
                onClick={handleSubmit}
              >
                {signedIn === false
                  ? say("Συνέχεια με λογαριασμό", "Continue with an account")
                  : say("Ολοκλήρωση Εγγραφής", "Complete registration")}
              </Button>
            )}
          </div>
        </div>

        {/* Already a customer? */}
        <p
          style={{
            textAlign:  "center",
            marginTop:  "1.5rem",
            fontSize:   "0.8125rem",
            color:      "var(--color-text-muted)",
          }}
        >
          {say("Εγγραφή ως πελάτης;", "Signing up as a customer?")}{" "}
          <Link href="/register" style={styles.link}>{say("Εδώ →", "Here →")}</Link>
        </p>
      </div>
    </div>
  );
}

// =============================================================
// SHARED STYLES (object literals — all inline for RSC-safe reuse)
// =============================================================
const styles = {
  card: {
    backgroundColor: "var(--color-bg-elevated)",
    borderRadius:    "16px",
    padding:         "2rem",
    boxShadow:       "0 2px 24px rgba(0,0,0,0.07)",
  } satisfies React.CSSProperties,

  notice: {
    display: "flex", flexDirection: "column" as const, gap: "0.375rem", marginBottom: "1rem", padding: "0.75rem 1rem",
    borderRadius: "10px", backgroundColor: "var(--color-primary-bg)", color: "var(--color-text)", fontSize: "0.875rem", lineHeight: 1.5,
  } satisfies React.CSSProperties,

  noticeButton: {
    padding: 0, border: "none", background: "none", font: "inherit", fontWeight: 600,
    color: "var(--color-primary-dark)", textDecoration: "underline", cursor: "pointer",
  } satisfies React.CSSProperties,

  stepTitle: {
    fontSize:     "1.25rem",
    fontWeight:   700,
    color:        "var(--color-text)",
    margin:       "0 0 0.375rem",
  } satisfies React.CSSProperties,

  stepSubtitle: {
    fontSize:     "0.875rem",
    color:        "var(--color-text-muted)",
    margin:       "0 0 1.5rem",
    lineHeight:   1.55,
  } satisfies React.CSSProperties,

  tierLabel: {
    fontSize:     "0.8rem",
    fontWeight:   700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.06em",
    color:        "var(--color-text-muted)",
    margin:       "0 0 0.625rem",
  } satisfies React.CSSProperties,

  categoryGrid: {
    display:             "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap:                 "0.5rem",
  } satisfies React.CSSProperties,

  categoryCard: {
    display:        "flex",
    flexDirection:  "column" as const,
    alignItems:     "center",
    gap:            "0.375rem",
    padding:        "0.75rem 0.5rem",
    border:         "1.5px solid",
    borderRadius:   "10px",
    cursor:         "pointer",
    transition:     "border-color 0.15s, background-color 0.15s",
    background:     "none",
  } satisfies React.CSSProperties,

  planGrid: {
    display:   "flex",
    gap:       "0.75rem",
    flexWrap:  "wrap" as const,
  } satisfies React.CSSProperties,

  textarea: {
    width:        "100%",
    padding:      "0.625rem 0.875rem",
    border:       "1.5px solid var(--color-border)",
    borderRadius: "10px",
    fontSize:     "0.9375rem",
    fontFamily:   "inherit",
    color:        "var(--color-text)",
    outline:      "none",
    resize:       "vertical" as const,
    lineHeight:   1.55,
    boxSizing:    "border-box" as const,
  } satisfies React.CSSProperties,

  fieldRow: {
    display:             "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 8rem), 1fr))",
    gap:                 "0.75rem",
  } satisfies React.CSSProperties,

  checkboxLabel: {
    display:    "flex",
    gap:        "0.625rem",
    alignItems: "flex-start",
    cursor:     "pointer",
    fontSize:   "0.875rem",
    lineHeight: 1.5,
    color:      "var(--color-text)",
  } satisfies React.CSSProperties,

  link: {
    color:          "var(--color-primary-text)",
    textDecoration: "underline",
  } satisfies React.CSSProperties,
} as const;
