// =============================================================
// scripts/part-bookings.mjs: the site without bookings
// =============================================================
// For whoever needs only a list of people with profile, phone and reviews,
// such as an association with its members. The largest part, so it has a file
// of its own; how a part is written is explained in scripts/parts.mjs.
//
// WHAT CHANGES FOR PEOPLE
//   - a profile offers the phone and nothing else
//   - registration has four steps instead of five
//   - no "My bookings", no bookings or hours tab in the dashboard
//   - no "verified" review: that badge means a booking that happened. The
//     professional's invitation stays, and so does the plain review
//   - the switches for emails and phone notifications lived in "My bookings",
//     so they move to the profile (customer) and to the reviews tab (professional)
//
// The database closes too: migration 999 of the copy keeps every professional
// at "phone only", and saves no booking, whoever asks.
// =============================================================

const DASH = "app/[locale]/dashboard/page.tsx", PRO = "app/[locale]/professional/[slug]/page.tsx";
const SEARCH = "app/[locale]/services/page.tsx", AREA = "app/[locale]/[category]/[area]/page.tsx";
const SIGNUP = "app/[locale]/register/professional/page.tsx", ADMIN = "app/[locale]/admin/page.tsx";
const PROFILE = "app/[locale]/profile/page.tsx", PANEL = "components/professional/ActionPanel.tsx";
const FILTERS = "components/services/FiltersBar.tsx", EMAIL = "supabase/functions/send-notification-emails/template.ts";
const MAILS = "components/profile/BookingEmailsSetting.tsx", PUSH = "components/push/PushSwitch.tsx";

/** Who hears of what, now that there is no bookings page to hold the switches */
const MY_MESSAGES = `// =============================================================
// components/profile/MyMessages.tsx
// =============================================================
// The switches for phone notifications and emails, for whoever is signed in.
// =============================================================

import { PushSetting } from "@/components/push/PushSwitch";
import BookingEmailsSetting from "@/components/profile/BookingEmailsSetting";
import { createClient } from "@/lib/supabase/server";

export default async function MyMessages({ forProfessional = false }: { forProfessional?: boolean }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  // A row means that this person switched the emails off
  const { data: off } = await supabase.from("email_unsubscribes").select("id").eq("user_id", user.id).limit(1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", margin: "0 0 1.25rem" }}>
      <PushSetting />
      <BookingEmailsSetting initialOn={!off?.length} forProfessional={forProfessional} />
    </div>
  );
}
`;

const MIGRATION = `-- =============================================================
-- 999: this site has no bookings
-- =============================================================
-- The tables stay, empty, so that bookings can be added later without moving
-- anything. Until then a professional can only be "phone only", and no booking
-- is saved, even by somebody who talks to the database without our pages.
-- To add bookings: drop both triggers and both functions.
-- =============================================================
CREATE OR REPLACE FUNCTION private.only_by_phone() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  NEW.booking_mode := 'contact';
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_only_by_phone ON public.professionals;
CREATE TRIGGER trg_only_by_phone BEFORE INSERT OR UPDATE ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.only_by_phone();
UPDATE public.professionals SET booking_mode = 'contact' WHERE booking_mode IS DISTINCT FROM 'contact';

CREATE OR REPLACE FUNCTION private.no_bookings() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  RAISE EXCEPTION 'this site has no bookings';
END $$;
DROP TRIGGER IF EXISTS trg_no_bookings ON public.bookings;
CREATE TRIGGER trg_no_bookings BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.no_bookings();
`;

const TEST = `// The site without bookings: nothing offers one, and the database refuses it
import { test, expect, pro, root, must, cleanSlate, dbAs, customerId, day, PEOPLE } from "./lib";

test.beforeAll(cleanSlate);

test("Β1 the profile offers the phone and no booking", async ({ as }) => {
  const page = await as("customer");
  await page.goto(\`/professional/\${(await pro("pro")).slug}\`);
  await expect(page.locator("main, body").first()).toContainText(PEOPLE.pro.pro.last);
  await expect(page.getByRole("button", { name: /ραντεβού|κράτηση|ημερομηνία/i })).toHaveCount(0);
});

test("Β2 the old addresses are gone", async ({ as }) => {
  const page = await as("customer");
  for (const path of ["/my-bookings", "/bookings/00000000-0000-4000-8000-000000000000"])
    expect((await page.goto(path))!.status(), path).toBe(404);
});

test("Β3 no booking is saved, not even straight in the database", async () => {
  const row = { customer_id: await customerId("customer"), professional_id: (await pro("pro")).id, booking_mode: "date", booking_date: day(5) };
  for (const c of [await dbAs("customer"), root]) expect((await c.from("bookings").insert(row)).error).not.toBeNull();
  await (await dbAs("pro")).from("professionals").update({ booking_mode: "full" }).eq("id", row.professional_id);
  expect((await must(root.from("professionals").select("booking_mode").eq("id", row.professional_id).single())).booking_mode).toBe("contact");
});

test("Β4 the switch for the emails is still there, for both", async ({ as }) => {
  for (const [who, path] of [["customer", "/profile"], ["pro", "/dashboard?tab=reviews"]] as const) {
    const page = await as(who);
    await page.goto(path);
    const box = page.locator("#booking-emails").getByRole("switch");
    await expect(box).toBeChecked();
    await box.click();
    const rows = async () => (await must(root.from("email_unsubscribes").select("id").eq("user_id", (await dbAs(who)).uid))).length;
    await expect.poll(rows).toBe(1);
    await box.click();
    await expect.poll(rows).toBe(0);
  }
});

test("Β5 no page speaks of bookings", async ({ page, as }) => {
  test.setTimeout(150_000);
  const words = /κρατήσεις|κράτηση|ραντεβού|booking|appointment|book (now|online)/i;
  const slug = (await pro("pro")).slug;
  const open: ["customer" | "pro" | "admin" | null, string[]][] = [
    [null, ["", "/services", "/professionals", "/professionals/pricing", "/how-it-works", "/reviews-policy", "/contact", "/register", "/register/professional", \`/professional/\${slug}\`]],
    ["customer", ["/profile", "/favorites"]],
    ["pro", ["overview", "profile", "reviews", "areas", "business", "referrals", "subscription"].map((t) => \`/dashboard?tab=\${t}\`)],
    ["admin", ["/admin", "/admin?tab=professionals", "/admin?tab=reports"]],
  ];
  for (const [who, paths] of open) {
    const w = who ? await as(who) : page;
    for (const lang of ["", "/en"]) for (const path of paths) {
      await w.goto(\`\${lang}\${path}\` || "/");
      await w.waitForTimeout(300);
      expect((await w.locator("body").innerText()).match(words)?.[0], \`\${lang}\${path}\`).toBeUndefined();
    }
  }
});
`;

/** Kinds of email that only a booking can send */
const BOOKING_EMAILS = ["requested", "cancelled_by_customer", "answer_reminder", "expired_unanswered", "confirmed", "declined", "completed",
  "cancelled_by_professional", "no_answer_yet", "expired", "review_reminder", "day_before", "did_it_happen", "said_not_happened"];

const NOBODY = "00000000-0000-4000-8000-000000000000";
const SENDER = "supabase/functions/send-notification-emails/index.ts", PHONE_SQL = "supabase/migrations/038_phone_notifications.sql";

const part = {
  name: "Κρατήσεις και ημερολόγιο",
  remove: [
    "app/[locale]/bookings", "app/[locale]/my-bookings", "app/api/bookings", "app/actions/booking.ts",
    "components/booking/RefreshWhileWaiting.tsx", "components/booking/ReviewButton.tsx",
    "components/booking/SendToAnotherButton.tsx", "components/booking/SimilarProfessionals.tsx",
    "components/dashboard/BookingsTab.tsx", "components/dashboard/AvailabilityEditor.tsx",
    "components/professional/DateBookingForm.tsx", "components/professional/FullCalendarBookingForm.tsx",
    "components/professional/BookingExtras.tsx", "lib/bookings.ts", "lib/open-today.ts",
    "tests/e2e/03-customer-booking.spec.ts", "tests/e2e/10-booking-page.spec.ts", "tests/db/booking_clock.sql",
  ],
  add: {
    "components/profile/MyMessages.tsx": MY_MESSAGES,
    "supabase/migrations/999_without_bookings.sql": MIGRATION,
    "tests/copy/90-without-bookings.spec.ts": TEST,
  },
  // Three other pages use its small message box
  keepOnly: { "components/booking/BookingActions.tsx": ["export function ActionResult"] },
  drop: [
    ["components/dashboard/DashboardNav.tsx", 'if (bookingMode === "full") {'],
    [SEARCH, "{/* Booking mode badge */}"], [SEARCH, "{/* Works today, by"], [SEARCH, "if (modeFilter) {"],
    [SEARCH, "const MODE_COLOR: Record"], [SEARCH, "// Booking mode translated label"],
    [AREA, "const MODE_META: Record"], [AREA, "<span", "<ModeLabel mode={pro.booking_mode}>"],
    [FILTERS, "{/* ── Booking mode ── */}"], [FILTERS, "{/* ── Available today ── */}"], [FILTERS, "const MODE_OPTIONS = ["],
    [PRO, "{/* Booking mode */}"], [PRO, "{/* Works today, by"], [PRO, "const bookingLabels: Record"],
    [PANEL, "async function handleBookClick() {"], [PANEL, "async function getSession() {"], [PANEL, "const outlineBtn: React.CSSProperties = {"], [PANEL, 'const bookingContent = bookingMode !== "contact" ? ('],
    [PANEL, "{bookingContent && (", null, 2], [PANEL, '{modal === "login-booking" && ('],
    [PANEL, "{/* Date mode — real booking form */}"], [PANEL, "{/* Full calendar booking form */}"],
    [SIGNUP, "const BOOKING_MODES: {"], [SIGNUP, "function Step2({"], [SIGNUP, '<SummaryRow label={say("Κράτηση", "Bookings")}>'],
    ["components/dashboard/ProfileEditor.tsx", "{/* ── Booking mode card ── */}"],
    ["components/dashboard/ProfileEditor.tsx", "const BOOKING_MODES = ["],
    ["app/[locale]/how-it-works/page.tsx", "function BookingModesSection() {"],
    [PROFILE, "{/* Bookings count */}"], [PROFILE, "{/* ── My Bookings shortcut card ── */}"],
    ["components/layout/Navbar.tsx", "{/* My Bookings — visible to all"], ["components/layout/Navbar.tsx", "{/* My Bookings — all logged-in users */}"],
    ["components/admin/ReportsTab.tsx", "{/* The booking, when the report is about one */}"],
    [SENDER, "interface Booking {"], [SENDER, "/** What happened, for the email: who the other person is"],
    ...BOOKING_EMAILS.map((kind) => [EMAIL, `  ${kind}: {`]),
    // The stories of the full check that need a booking
    ["tests/copy/01-visitor.spec.ts", 'test("Ε4 '],
    ...["Π5", "Π6", "Π7", "Π8"].map((n) => ["tests/copy/02-customer.spec.ts", `test("${n} `]),
    ...["Ζ3", "Ζ4", "Ζ5"].map((n) => ["tests/copy/03-professional.spec.ts", `test("${n} `]),
    ...["Χ2", "Χ3", "Χ9", "Χ10"].map((n) => ["tests/copy/05-forbidden.spec.ts", `test("${n} `]),
    ...["Σ1", "Σ2", "Σ3", "Σ4", "Σ6"].map((n) => ["tests/copy/06-break-it.spec.ts", `test("${n} `]),
    ["tests/e2e/04-professional-dashboard.spec.ts", 'test("bookings tab'],
    ["tests/e2e/06-spot-checks.spec.ts", 'test("full-calendar professional profile'],
  ],
  dropLines: [
    ["components/dashboard/DashboardNav.tsx", 'id: "bookings"'],
    [DASH, "import BookingsTab "], [DASH, "import AvailabilityEditor "], [DASH, 't("overview.stats.bookings")'],
    [DASH, 't("tabs.bookings")'], [DASH, 'say("Διαθεσιμότητα", "Availability")'], [DASH, "  bookingsCount: number;"],
    [SEARCH, "import { openToday }"], [SEARCH, "const open = await openToday("], [SEARCH, "const isOpen = "], [SEARCH, "if (availToday)"],
    [SEARCH, "openToday:   isOpen(pro)", 2], [SEARCH, "  openToday:   boolean;"], [SEARCH, "const modeFilter "], [SEARCH, "const availToday "],
    [SEARCH, "const modeMeta = "], [SEARCH, "import { ModeLabel }"],
    [AREA, "const modeMeta = "], [AREA, "import { ModeLabel }"], [AREA, "✓ Online κράτηση ή τηλεφωνική"], [AREA, "✓ Οι κριτικές από κράτηση"],
    [FILTERS, "const currentMode "], [FILTERS, "const currentAvail "], [FILTERS, "    currentMode,"], [FILTERS, '    currentAvail === "1" ? "1" : "",'],
    [PRO, "import { openToday }"], [PRO, "const worksToday = "], [PRO, "const modeLabel = bookingLabels"], [PRO, "reviewCompletedBookingId = bookingRes"],
    [PRO, "bookingMode={pro.booking_mode}", 2], [PRO, "bookingEnabled={pro.booking_enabled}", 2], [PRO, " services={services}", 2],
    [PANEL, "import DateBookingForm "], [PANEL, "bookingMode:    "], [PANEL, "  bookingMode,"], [PANEL, "bookingEnabled: boolean;"], [PANEL, "  bookingEnabled,"],
    [PANEL, "/** Service catalog — passed"], [PANEL, "services?: "], [PANEL, "services = [],"], [PANEL, "      {bookingContent}"],
    [SIGNUP, "const modeMeta = "], [SIGNUP, "{step === 2 && <Step2 "], [SIGNUP, "case 2: return true;"],
    ["app/[locale]/how-it-works/page.tsx", "<BookingModesSection />"], ["app/[locale]/how-it-works/page.tsx", 't("faq4Q")'],
    [ADMIN, "let bookingCount "], [ADMIN, 'supabase.from("bookings")'], [ADMIN, "bookingCount  = bookRes"], [ADMIN, "value: bookingCount,"],
    ["app/[locale]/reviews-policy/page.tsx", "Επαληθευμένη: το ραντεβού"], ["app/[locale]/reviews-policy/page.tsx", "Να μας εμποδίσει να σε ρωτήσουμε"],
    [SENDER, "    bookingDetails(supabase, row),"],
    ["app/robots.ts", '"/my-bookings"'], ["app/robots.ts", '"/en/my-bookings"'], ["app/robots.ts", '"/bookings/"'], ["app/robots.ts", '"/en/bookings/"'],
    ["tests/copy/07-user-text.spec.ts", 'await makeBooking("customer", "pro2"'],
    ["tests/e2e/07-public-pages.spec.ts", 'path: "/my-bookings"'],
  ],
  edits: [
    // Dashboard
    [DASH, '        ) : tab === "bookings" ? (\n          <BookingsTab professionalId={pro.id} />\n', ""],
    [DASH, '        ) : tab === "availability" ? (\n          <AvailabilityEditor professionalId={pro.id} />\n', ""],
    [DASH, "  bookingsCount,\n", ""], [DASH, " bookingsCount={bookingsCount ?? 0}", ""],
    [DASH, '  // ── Bookings count (queried directly — always accurate) ───\n  const { count: bookingsCount } = await supabase\n    .from("bookings")\n    .select("id", { count: "exact", head: true })\n    .eq("professional_id", pro.id);\n\n', ""],
    [DASH, "          <ReviewsTab professionalId={pro.id} />", "          <><MyMessages forProfessional /><ReviewsTab professionalId={pro.id} /></>"],
    [DASH, "import ReviewsTab ", 'import MyMessages from "@/components/profile/MyMessages";\nimport ReviewsTab '],
    // Customer's own page
    [PROFILE, '            gridTemplateColumns: "1fr 1fr",\n', ""],
    [PROFILE, "        {/* ── Editable form + change password", "        <MyMessages />\n\n        {/* ── Editable form + change password"],
    [PROFILE, "import CustomerProfileForm ", 'import MyMessages from "@/components/profile/MyMessages";\nimport CustomerProfileForm '],
    [PROFILE, '  // ── 4. Fetch bookings count (0 if no customer row yet) ───────\n  const { count: bookingsCount } = customer\n    ? await supabase\n        .from("bookings")\n        .select("id", { count: "exact", head: true })\n        .eq("customer_id", customer.id)\n    : { count: 0 };\n\n', ""],
    // Profile of a professional
    [PRO, "let reviewCompletedBookingId", "const reviewCompletedBookingId"], [PRO, "const [bookingRes, reviewRes, favoriteRes]", "const [reviewRes, favoriteRes]"],
    [PRO, '        supabase\n          .from("bookings")\n          .select("id")\n          .eq("professional_id", pro.id)\n          .eq("customer_id", custRow.id)\n          .eq("status", "completed")\n          .limit(1)\n          .maybeSingle(),\n', ""],
    [PANEL, 'import FullCalendarBookingForm, {\n  type ServiceItem,\n}                                 from "@/components/professional/FullCalendarBookingForm";\n', ""],
    [PANEL, "import { Phone, Calendar, ", "import { Phone, "],
    [PANEL, '"login-phone" | "login-booking" | "booking" | null', '"login-phone" | null'],
    // Registration: five steps become four
    [SIGNUP, "const TOTAL_STEPS = 5;", "const TOTAL_STEPS = 4;"], [SIGNUP, '["Κράτηση", "Bookings"], ', ""],
    [SIGNUP, "case 3: return true;", "case 2: return true;"], [SIGNUP, "      case 4:\n", "      case 3:\n"], [SIGNUP, "case 5: return", "case 4: return"],
    [SIGNUP, "if (!isStepValid(5)", "if (!isStepValid(4)"], [SIGNUP, "disabled={!isStepValid(5)", "disabled={!isStepValid(4)"],
    [SIGNUP, "{step === 3 && (", "{step === 2 && ("], [SIGNUP, "{step === 4 && <Step4", "{step === 3 && <Step4"], [SIGNUP, "{step === 5 && (", "{step === 4 && ("],
    [ADMIN, "const [custRes, bookRes]", "const [custRes]"],
    // Texts that stand in the code
    [AREA, "call or book online on", "and call on"], [AREA, "κάλεσε ή κλείσε ραντεβού στο", "και κάλεσε στο"],
    [AREA, "call or book directly", "and call directly"], [AREA, "κάλεσε ή κλείσε ραντεβού απευθείας", "και κάλεσε απευθείας"],
    ["app/[locale]/dashboard/card/page.tsx", "Δες τη δουλειά μου, κλείσε ραντεβού, πες τη γνώμη σου.", "Δες τη δουλειά μου, κάλεσέ με, πες τη γνώμη σου."],
    ["app/[locale]/dashboard/card/page.tsx", "See my work, book me, tell your opinion.", "See my work, call me, tell your opinion."],
    ["components/dashboard/ProfileQr.tsx", "βλέπει τη δουλειά σου και κλείνει ραντεβού.", "βλέπει τη δουλειά σου και σε καλεί."],
    ["components/dashboard/ProfileQr.tsx", "sees your work and can book you.", "sees your work and can call you."],
    ["components/dashboard/ProfileQr.tsx", "Δες τη δουλειά μου και κλείσε ραντεβού:", "Δες τη δουλειά μου και κάλεσέ με:"],
    ["components/dashboard/ProfileQr.tsx", "See my work and book me:", "See my work and call me:"],
    [MAILS, "Email για τις κρατήσεις μου", "Email για τις κριτικές μου"], [MAILS, "Emails about my bookings", "Emails about my reviews"],
    [MAILS, "έτσι μαθαίνεις αμέσως ότι κάποιος ζήτησε ραντεβού.", "έτσι μαθαίνεις αμέσως ότι κάποιος έγραψε κριτική για σένα."],
    [MAILS, "this is how you hear at once that someone asked for an appointment.", "this is how you hear at once that someone reviewed you."],
    [MAILS, "έτσι επιβεβαιώνονται οι κρατήσεις σου.", "έτσι μαθαίνεις ότι σου απάντησαν σε μια κριτική."],
    [MAILS, "this is how your bookings are confirmed.", "this is how you hear that someone answered your review."],
    [PUSH, "Μαθαίνεις αμέσως τα νέα για τα ραντεβού σου", "Μαθαίνεις αμέσως τα νέα για τις κριτικές σου"], [PUSH, "You hear at once about your appointments", "You hear at once about your reviews"],
    [PUSH, "να μαθαίνεις αμέσως τα νέα για τα ραντεβού σου", "να μαθαίνεις αμέσως τα νέα για τις κριτικές σου"], [PUSH, "to hear at once about your appointments", "to hear at once about your reviews"],
    [PUSH, "Να χτυπάει το κινητό σου όταν σε ζητάνε;", "Να χτυπάει το κινητό σου όταν σου γράφουν κριτική;"], [PUSH, "Shall your phone ring when someone asks for you?", "Shall your phone ring when someone reviews you?"],
    [PUSH, "Για να απαντάς όσο ο πελάτης περιμένει ακόμα.", "Για να απαντάς όσο είναι ακόμα πρόσφατη."], [PUSH, "So that you answer while the customer is still waiting.", "So that you answer while it is still fresh."],
    [PUSH, "μόνο για τα ραντεβού σου", "μόνο για τις κριτικές σου"], [PUSH, "only about your appointments", "only about your reviews"],
    // Emails and phone notifications lead to pages that exist
    ["supabase/functions/send-notification-emails/push.ts", 'row.link : "/my-bookings"', 'row.link : "/profile"'],
    [SENDER, "{ type Details, notificationEmail }", "{ notificationEmail }"], [SENDER, "const [account, off, customer, details]", "const [account, off, customer]"],
    [SENDER, "{ ...row, details }", "{ ...row, details: null }"],
    [PHONE_SQL, "This is how you will hear about your appointments.", "This is how you will hear about your reviews."],
    [PHONE_SQL, "Έτσι θα μαθαίνεις τα νέα για τα ραντεβού σου.", "Έτσι θα μαθαίνεις τα νέα για τις κριτικές σου."], [PHONE_SQL, "'/my-bookings', 'inbox', 'push_test'", "'/profile', 'inbox', 'push_test'"],
    [EMAIL, 'row.link : "/my-bookings"', 'row.link : "/profile"'], [EMAIL, '"/dashboard?tab=bookings" : "/my-bookings"', '"/dashboard?tab=reviews" : "/profile"'],
    [EMAIL, "τα email για τις κρατήσεις και τις κριτικές σου", "τα email για τις κριτικές σου"], [EMAIL, "emails about your bookings and reviews are on", "emails about your reviews are on"],
    [EMAIL, "είναι ακόμα σε demo. Το ραντεβού δεν είναι πραγματικό.", "είναι ακόμα σε demo."], [EMAIL, "is still a demo. This is not a real appointment.", "is still a demo."],
    // The full check
    ["tests/copy/01-visitor.spec.ts", '"/my-bookings", ', ""], ["tests/copy/07-user-text.spec.ts", ', "/my-bookings"', ""], ["tests/copy/07-user-text.spec.ts", '"overview", "bookings", "reviews"', '"overview", "reviews"'],
    ["tests/copy/03-professional.spec.ts", '"bookings", "reviews", "availability", ', '"reviews", '],
    ["tests/copy/03-professional.spec.ts", "  await next.click();\n  await next.click();\n  await next.click();\n", "  await next.click();\n  await next.click();\n"],
  ],
  texts: {
    el: {
      "home.brandPoint2": "Κριτικές πελατών, με ξεχωριστό σήμα όταν τις ζήτησε ο επαγγελματίας",
      "home.brandExplain": "Οι επαγγελματίες δουλεύουν σκληρά και δεν πρέπει να δίνουν ποσοστό από κάθε εργασία. Στο Trustia.gr πληρώνουν ένα σταθερό ποσό συνδρομής και κρατούν ό,τι κερδίζουν. Οι πελάτες διαβάζουν κριτικές και καλούν απευθείας, χωρίς κρυφές χρεώσεις.",
      "home.howStep3Title": "Κάλεσε", "home.howStep3Desc": "Επικοινώνησε απευθείας. Χωρίς ενδιάμεσους.",
      "home.howStep2Desc": "Δες κριτικές και τιμές. Επέλεξε τον καλύτερο για σένα.",
      "home.howHomeStep2Title": "Επικοινωνία", "home.howHomeStep2Desc": "Δείτε το τηλέφωνο και καλέστε απευθείας, χωρίς ενδιάμεσους.",
      "services.metaDescCatLocation": "{catName}, {location}: επαγγελματίες με κριτικές, απευθείας επικοινωνία, 0% προμήθεια.",
      "howItWorks.step3Desc": "Κάλεσε απευθείας. Μηδέν προμήθεια.", "howItWorks.proStep3Desc": "Εμφανίσου στα αποτελέσματα αναζήτησης και δέξου κλήσεις.",
      "howItWorks.customerStep2Desc": "Δες προφίλ, κριτικές και τιμές. Χωρίς δέσμευση.",
      "howItWorks.customerStep3Title": "Επικοινωνία", "howItWorks.customerStep3Desc": "Δες το τηλέφωνο και κάλεσε απευθείας.",
      "howItWorks.proPageStep2Desc": "Φωτογραφίες, υπηρεσίες, τιμές. Σε λίγα λεπτά ορατός σε όλη την Ελλάδα.",
      "howItWorks.proPageStep3Title": "Κλήσεις από Πελάτες", "howItWorks.proPageStep3Desc": "Οι πελάτες σε βρίσκουν μέσω αναζήτησης ή Google και σε καλούν απευθείας.",
      "howItWorks.faq5A": "Υπάρχουν δύο τύποι κριτικών με διαφορετική βαρύτητα: Προσκεκλημένη (μέσω προσκλητηρίου link, βάρος 1×) και Χρήστη (οποιοσδήποτε εγγεγραμμένος, βάρος 0.5×). Η βαθμολογία είναι σταθμισμένος μέσος όρος.",
      "professionals.compRow1Label": "Προμήθεια ανά δουλειά", "professionals.step1Desc": "Επέλεξε κατηγορία και πλάνο. Δεν χρειάζεσαι πιστωτική κάρτα.",
      "professionals.step3Title": "Σε Καλούν Πελάτες", "professionals.step3Desc": "Πελάτες σε βρίσκουν μέσω αναζήτησης ή Google και σε καλούν απευθείας.",
      "professionals.feat1Title": "Απευθείας Τηλέφωνο", "professionals.feat1Desc": "Ο πελάτης βλέπει το τηλέφωνό σου με ένα πάτημα και σε καλεί. Κανείς ανάμεσα.",
      "professionals.feat2Desc": "Οι κριτικές από δική σου πρόσκληση μετράνε διπλά από τις απλές. Στείλε το link ή δείξε το QR μετά τη δουλειά.",
      "professionals.feat3Title": "Διακοπές με Ένα Κλικ", "professionals.feat3Desc": "Βάλε τις ημέρες που λείπεις και το προφίλ σου δεν εμφανίζεται στην αναζήτηση ως την επιστροφή σου.",
      "professionals.feat5Desc": "Πόσοι είδαν το προφίλ σου, πόσες φορές άνοιξαν το τηλέφωνό σου και πόσες κριτικές έχεις.",
      "business.bookNow": "Επικοινωνία", "business.ctaTitle": "Μίλα με {name}", "business.ctaSub": "Δες κριτικές, υπηρεσίες και τηλέφωνο στο προφίλ.",
    },
    en: {
      "home.brandPoint2": "Customer reviews, with a separate mark when the professional asked for them",
      "home.brandExplain": "Professionals work hard and shouldn't give away a percentage of every job. At Trustia.gr they pay a fixed subscription and keep everything they earn. Customers read reviews and call directly, with no hidden fees.",
      "home.howStep3Title": "Call", "home.howStep3Desc": "Contact directly. No middlemen.",
      "home.howStep2Desc": "See reviews and prices. Choose the best match for you.",
      "home.howHomeStep2Title": "Contact", "home.howHomeStep2Desc": "See the phone number and call directly, with no middlemen.",
      "services.metaDescCatLocation": "Find {catName} in {location}. Professionals with customer reviews, direct contact, 0% commission.",
      "howItWorks.step3Desc": "Call directly. Zero commission.", "howItWorks.proStep3Desc": "Appear in search results and receive calls.",
      "howItWorks.customerStep2Desc": "Browse profiles, reviews and prices. No commitment.",
      "howItWorks.customerStep3Title": "Contact", "howItWorks.customerStep3Desc": "See the phone number and call directly.",
      "howItWorks.proPageStep2Desc": "Photos, services, prices. Visible across Greece in a few minutes.",
      "howItWorks.proPageStep3Title": "Calls from Customers", "howItWorks.proPageStep3Desc": "Customers find you via search or Google and call you directly.",
      "howItWorks.faq5A": "There are two review types with different weights: Invited (via professional's invite link, weight 1×) and User (any registered user, weight 0.5×). The rating is a weighted average.",
      "professionals.compRow1Label": "Commission per job", "professionals.step1Desc": "Choose your category and plan. No credit card needed.",
      "professionals.step3Title": "Customers Call You", "professionals.step3Desc": "Customers find you via search or Google and call you directly.",
      "professionals.feat1Title": "Direct Phone Calls", "professionals.feat1Desc": "Customers see your number with one press and call you. Nobody in between.",
      "professionals.feat2Desc": "Reviews you invited count twice as much as plain ones. Send the link or show the QR code after the job.",
      "professionals.feat3Title": "Holidays with One Click", "professionals.feat3Desc": "Set the days you are away and your profile stays out of the search until you are back.",
      "professionals.feat5Desc": "How many saw your profile, how often your phone number was opened, and how many reviews you have.",
      "business.bookNow": "Contact", "business.ctaTitle": "Talk to {name}", "business.ctaSub": "See reviews, services and phone number on the profile.",
    },
  },
  close: {
    functions: {
      booking_action: { p_booking_id: NOBODY, p_action: "confirm", p_reason: null }, booking_phone: { p_booking_id: NOBODY }, similar_professionals: { p_booking_id: NOBODY },
      send_to_another: { p_booking_id: NOBODY, p_professional_id: NOBODY }, try_booking_answer: { p_booking_id: NOBODY, p_accept: true },
    },
    tables: ["bookings", "booking_steps", "availability_slots"],
  },
  gone: /my-bookings|\/bookings\/|from\("(bookings|availability_slots)"\)|booking_action|BOOKING_MODES|<ModeLabel/,
};
export default part;
