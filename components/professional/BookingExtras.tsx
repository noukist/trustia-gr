// =============================================================
// components/professional/BookingExtras.tsx
// =============================================================
// Parts shared by the two booking forms (DateBookingForm and
// FullCalendarBookingForm):
//   • DemoBookingNote   the site is a demo, nobody will come
//   • NameField         the customer's name, only when the account has none
//   • PhoneField        the customer's phone, for the professional
//   • useCustomerPhone  fills it in from the customer's profile
//   • BookingTerms      one line at the send button: whom the job is agreed with
//   • JobPlaceField     where the job is, for the professional
//   • useJobPlace       fills it in from the search (?place=…)
//   • refusalText       why the database refused it
//   • BookingSent       after sending: until when, and where to follow it
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { useLocale } from "next-intl";
import { ActionResult } from "@/components/booking/BookingActions";
import Button from "@/components/ui/Button";
import { PushInvite } from "@/components/push/PushSwitch";
import { momentLabel } from "@/lib/bookings";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { SITE_IS_DEMO } from "@/lib/demo";
import { useSay, type Say } from "@/lib/say";
import LocationAutocomplete from "@/components/ui/LocationAutocomplete";
import { farPlace, type FarPlace } from "@/app/actions/job-place";
import { placeName } from "@/lib/places";
import type { FoundPlace } from "@/lib/area-choice";

/** Shown before anything is filled in, so nobody waits for a real visit */
export function DemoBookingNote() {
  const say = useSay();
  if (!SITE_IS_DEMO) return null;
  return (
    <p
      style={{
        display: "flex", gap: "0.5rem", alignItems: "flex-start",
        margin: "0 0 1.25rem", padding: "0.75rem 0.875rem", borderRadius: "10px",
        backgroundColor: "var(--color-accent-bg)", color: "var(--color-text)",
        fontSize: "0.8125rem", lineHeight: 1.5, textAlign: "left",
      }}
    >
      <Info size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.1rem", color: "var(--color-accent-text)" }} />
      <span>
        <strong>{say("Είμαστε ακόμα σε demo, σύντομα κοντά σας!", "We are still a demo. The real thing is coming soon!")}</strong>{" "}
        {say("Μπορείς να δοκιμάσεις την κράτηση, αλλά δεν είναι πραγματικό ραντεβού.", "You can try the booking, but it is not a real appointment.")}
      </span>
    </p>
  );
}

/** Beside the send button. No tick: the customer only has to be able to know.
 *  The link opens in a new tab, so that a filled-in form is not lost. */
export function BookingTerms() {
  const say = useSay();
  return (
    <p style={{ margin: "0.75rem 0 0", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)", textAlign: "center" }}>
      {say("Η συμφωνία για τη δουλειά είναι με τον επαγγελματία, όχι με το Trustia.", "The job is agreed with the professional, not with Trustia.")}{" "}
      <Link href="/terms" target="_blank" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>
        {say("Όροι Χρήσης", "Terms of Use")}
      </Link>
    </p>
  );
}

/**
 * An account made with an email has no name, and the professional read "Customer".
 * Asked once, at the first booking, and kept in the profile.
 */
export function useCustomerName() {
  const [missing, setMissing] = useState(false);
  const [name, setName] = useState("");
  useEffect(() => {
    let open = true;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || user.user_metadata?.full_name) return;
      const { data, error } = await supabase.from("customers").select("display_name").eq("user_id", user.id).maybeSingle();
      if (open && !error && !data?.display_name?.trim()) setMissing(true);
    })();
    return () => { open = false; };
  }, []);
  return { missing, name, setName };
}

export const isNameOk = (name: string) => name.trim().length >= 2;

export const nameError = (say: Say) =>
  say("Γράψε το όνομά σου, για να ξέρει ο επαγγελματίας ποιος τον ζητά.", "Write your name, so that the professional knows who is asking.");

export function NameField({ value, onChange, disabled }: {
  value:     string;
  onChange:  (name: string) => void;
  disabled?: boolean;
}) {
  const say = useSay();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
      <label htmlFor="booking-name" style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
        {say("Πώς σε λένε; *", "Your name *")}
      </label>
      <input
        id="booking-name"
        type="text"
        autoComplete="name"
        maxLength={80}
        aria-required="true"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: "0.625rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "8px",
          fontSize: "1rem", fontFamily: "inherit", color: "var(--color-text)", backgroundColor: "var(--color-bg-elevated)",
          width: "100%", boxSizing: "border-box",
        }}
      />
    </div>
  );
}

/** The phone in the customer's profile, or else the one of their last booking.
 *  Editable for this booking only */
export function useCustomerPhone() {
  const [phone, setPhone] = useState("");
  useEffect(() => {
    let open = true;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("customers").select("id, phone").eq("user_id", user.id).maybeSingle();
      let known: string | null = data?.phone ?? null;
      if (data && !known) {
        // By customer_id: a professional may also read the bookings of their own customers
        const { data: last } = await supabase.from("bookings").select("customer_phone").eq("customer_id", data.id)
          .not("customer_phone", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
        known = last?.customer_phone ?? null;
      }
      // Never over something the person has already typed
      if (open && known) setPhone((typed) => typed || known);
    })();
    return () => { open = false; };
  }, []);
  return [phone, setPhone] as const;
}

/** Empty is fine; otherwise 10 to 15 digits, with spaces, dashes or a leading + */
export function isPhoneOk(phone: string): boolean {
  const digits = phone.replace(/[\s\-().]/g, "");
  return digits === "" || /^\+?\d{10,15}$/.test(digits);
}

export const phoneError = (say: Say) =>
  say("Το τηλέφωνο δεν είναι σωστό. Διόρθωσέ το ή άφησέ το κενό.", "The phone number is not valid. Correct it or leave it empty.");

export function PhoneField({ value, onChange, disabled }: {
  value:     string;
  onChange:  (phone: string) => void;
  disabled?: boolean;
}) {
  const say = useSay();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
      <label htmlFor="booking-phone" style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
        {say("Τηλέφωνό σου (προαιρετικό)", "Your phone (optional)")}
      </label>
      <input
        id="booking-phone"
        type="tel"
        autoComplete="tel"
        maxLength={20}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="booking-phone-hint"
        style={{
          padding: "0.625rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "8px",
          fontSize: "1rem", fontFamily: "inherit", color: "var(--color-text)", backgroundColor: "var(--color-bg-elevated)",
          width: "100%", boxSizing: "border-box",
        }}
      />
      <span id="booking-phone-hint" style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
        {say("Το δίνουμε μόνο σε αυτόν τον επαγγελματία, για να σε πάρει αν χρειαστεί. Αν πει όχι ή το ραντεβού ακυρωθεί, δεν το βλέπει πια.",
             "We give it only to this professional, to call you if needed. If they say no or the booking is cancelled, they no longer see it.")}
      </span>
    </div>
  );
}

export interface JobPlace { id: string; name: string }

/** The place they searched, which the results page put in the address of the profile */
export function useJobPlace() {
  const locale = useLocale();
  const [place, setPlace] = useState<JobPlace | null>(null);
  /** What the field starts with. Apart from the choice, so that typing does not start it anew */
  const [start, setStart] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("place");
    if (!id) return;
    let open = true;
    fetch(`/api/villages?id=${encodeURIComponent(id)}`).then((r) => r.json()).then(({ places: [found] }: { places: FoundPlace[] }) => {
      if (!open || !found) return;
      const name = placeName([found.name, found.where].filter(Boolean).join(", "), locale);
      setPlace({ id: found.id, name });
      setStart(name);
    }).catch(() => {}); // the field stays empty and can be filled in by hand
    return () => { open = false; };
  }, [locale]);
  return [place, setPlace, start] as const;
}

/** Only a place from the list is kept, never what was typed: an address belongs in the description, if at all */
export function JobPlaceField({ professionalId, value, start, onChange }: { professionalId: string; value: JobPlace | null; start: string; onChange: (place: JobPlace | null) => void }) {
  const say = useSay();
  const locale = useLocale();
  // With the place it was found for: an answer that comes late says nothing about the next place
  const [far, setFar] = useState<{ id: string; answer: FarPlace | null } | null>(null);
  const id = value?.id;
  useEffect(() => {
    if (!id) return;
    let open = true;
    farPlace(professionalId, id).then((answer) => { if (open) setFar({ id, answer }); }).catch(() => {}); // it only informs
    return () => { open = false; };
  }, [professionalId, id]);
  const tooFar = far && far.id === id ? far.answer : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
      <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
        {say("Σε ποια περιοχή; (προαιρετικό)", "Which area? (optional)")}
      </span>
      {/* In a box of its own: the field asks for 180px of its row, which in this column was height */}
      <div>
        <LocationAutocomplete
          key={start} // the place of the search arrives a moment after the field
          ownOnly
          defaultValue={start}
          placeholder={say("Χωριό ή περιοχή", "Village or area")}
          onTextChange={() => { if (value) onChange(null); }}
          onSelect={(p) => onChange({ id: p.placeId.replace(/^own-/, ""), name: p.displayName })}
        />
      </div>
      <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
        {say("Για να ξέρει ο επαγγελματίας πόσο μακριά είναι.", "So that the professional knows how far it is.")}
      </span>
      <div aria-live="polite">
        {tooFar && (
          <p style={{ margin: "0.25rem 0 0", padding: "0.75rem 0.875rem", borderRadius: "10px", backgroundColor: "var(--color-accent-bg)", color: "var(--color-text)", fontSize: "0.875rem", lineHeight: 1.5 }}>
            <strong>{say(`Είναι μακριά, περίπου ${tooFar.km} χλμ. Δουλεύει κοντά σε: ${placeName(tooFar.from, locale)}.`, `This is far, about ${tooFar.km} km. They work near: ${placeName(tooFar.from, locale)}.`)}</strong>{" "}
            {say("Πάρε πρώτα ένα τηλέφωνο, για να μάθεις αν έρχεται ως εκεί.", "Call first, to ask if they come that far.")}
          </p>
        )}
      </div>
    </div>
  );
}

/** Why the database refused a request, in words (check_new_booking in migration 031) */
export function refusalText(err: unknown, say: Say): string | null {
  // The sign-in ended while the form was open. A lost connection has another name
  if (err instanceof Error && err.name === "AuthSessionMissingError")
    return say("Η σύνδεσή σου έληξε. Συνδέσου ξανά και στείλε πάλι το αίτημα.", "You were signed out. Sign in and send the request again.");
  switch ((err as { message?: string })?.message) {
    case "slot_taken":    return say("Μόλις έκλεισε κάποιος αυτή την ώρα. Διάλεξε άλλη.", "Someone just booked this time. Please choose another one.");
    case "own_profile":   return say("Αυτό είναι το δικό σου προφίλ. Δεν μπορείς να κλείσεις ραντεβού με τον εαυτό σου.", "This is your own profile. You cannot book yourself.");
    case "not_bookable":  return say("Αυτή τη στιγμή δεν δέχεται κρατήσεις από εδώ. Δοκίμασε με τηλέφωνο.", "Bookings are not open here right now. Try by phone.");
    // The professional takes no more requests from this customer (157). Not said in so many words
    case "not_for_you":   return say("Δεν μπορείς να στείλεις αίτημα εδώ. Δες άλλους επαγγελματίες κοντά σου.", "You cannot send a request here. See other professionals near you.");
    case "past_time":     return say("Αυτή η ώρα πέρασε. Διάλεξε άλλη.", "This time has passed. Please choose another one.");
    case "too_far":       return say("Διάλεξε ημερομηνία μέσα στον επόμενο χρόνο.", "Choose a date within the next year.");
    case "outside_hours": return say("Δεν δουλεύει εκείνη την ώρα. Διάλεξε άλλη.", "Not available at that time. Please choose another one.");
    case "price_changed": return say("Οι υπηρεσίες ή οι τιμές άλλαξαν μόλις τώρα. Ανανέωσε τη σελίδα για να δεις τις σωστές.", "The services or prices have just changed. Reload the page to see the right ones.");
    case "too_long":      return say("Το κείμενο είναι πολύ μεγάλο. Γράψε το πιο σύντομα.", "The text is too long. Please shorten it.");
    // The limits of migration 050
    case "too_many_open":  return say("Έχεις ήδη τρία αιτήματα εδώ που περιμένουν απάντηση. Περίμενε να απαντηθούν ή ακύρωσε ένα από τις κρατήσεις σου.", "You already have three requests waiting for an answer here. Wait for an answer, or cancel one in your bookings.");
    case "too_many_today": return say("Έστειλες πολλά αιτήματα σήμερα. Δοκίμασε ξανά αύριο ή πάρε τηλέφωνο.", "You have sent many requests today. Try again tomorrow, or call.");
    default:              return null;
  }
}

/** "Book again": what the forms copy from the last booking with this professional */
export interface AgainBooking { description: string; serviceIds: string[] }

/** What the booking forms keep of the request they have just saved */
export interface SentBooking { id: string; response_deadline: string | null }

export function BookingSent({ booking, lostPhotos = 0 }: { booking: SentBooking; lostPhotos?: number }) {
  const say = useSay();
  const en  = useLocale() === "en";
  return (
    <>
      <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)", margin: "0 0 1.25rem", lineHeight: 1.6 }}>
        {/* Nobody answers by then while the profile is made up; the page of the booking explains it */}
        {!SITE_IS_DEMO && booking.response_deadline && <>{say("Απάντηση έως:", "Answer by:")} {momentLabel(booking.response_deadline, en)}. </>}
        {say("Θα σε ειδοποιήσουμε εδώ και με email.", "We will let you know here and by email.")}
      </p>
      {lostPhotos > 0 && (
        <div style={{ marginBottom: "1rem", textAlign: "left" }}>
          <ActionResult ok={false}>
            {say("Το αίτημα στάλθηκε, αλλά κάποια φωτογραφία δεν ανέβηκε. Πρόσθεσέ την από το κουμπί εδώ κάτω.", "The request was sent, but a photo was not uploaded. Add it with the button below.")}
          </ActionResult>
        </div>
      )}
      <div style={{ marginBottom: "0.625rem" }}>
        <Button href={`/bookings/${booking.id}`} fullWidth>{say("Παρακολούθησε το αίτημα", "Follow the request")}</Button>
      </div>
      <div style={{ marginBottom: "0.625rem" }}><PushInvite reason="answer" /></div>
    </>
  );
}
