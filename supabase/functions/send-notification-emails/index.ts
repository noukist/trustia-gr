// =============================================================
// supabase/functions/send-notification-emails/index.ts
// =============================================================
// Sends the notifications of the site to phones (push.ts) and as emails.
// The name says only emails, because it came first. Runs at Supabase
// (Edge Function, Deno), not at Vercel, because it needs to read the
// addresses: the key for that is already here and never leaves.
//
// HOW IT WORKS
//   The database writes a notification (migrations 010, 024) with
//   email_status = 'pending' (025). Right after an action that causes
//   one, the site calls this function (lib/email/notifications.ts). The
//   clock of the database does it too, through the site (031). It
//   asks the database for one waiting notification after the other, sends
//   it and notes the result. What did not leave is tried again (070).
//
// WHO GETS NONE
//   • news that is no longer true: "you have a new request" is tried again
//     for hours, and the customer may have cancelled it since
//   • anyone who switched the emails off (a row in email_unsubscribes),
//     except staff when somebody reports a danger (151), and members when
//     it is about the end, the payment or the price of their subscription
//     ("always" in template.ts). An offer is never one of these: it would
//     need the consent for offers (030); no notification is an offer today
//   • made-up accounts (…@example.invalid)
//
// THE KEY OF RESEND
//   Resend's integration keeps it on Vercel. The site passes it with each
//   call, plus the token Vercel gives to every request. We accept a key only
//   when that token proves the call comes from the live Trustia project:
//   with a key of their own, a stranger could read addresses in their log.
//   A secret RESEND_API_KEY here, if there is one, is used instead.
//
// DEPLOY: all three files, with the Supabase tools, verify_jwt off because the function checks
// the person itself. A merge on GitHub does not deploy it.
// =============================================================

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6";
import { type Details, ignoresSwitch, notificationEmail, stillTrue } from "./template.ts"; // how the email looks
import { sendWaitingPushes } from "./push.ts";                  // phone notifications

// Keep in step with SITE_IS_DEMO in lib/demo.ts
const SITE_IS_DEMO = true;

const SITE        = "https://www.trustia.gr";
const SENDER      = "Trustia <info@trustia.gr>"; // trustia.gr is verified at Resend
const PER_RUN     = 20;              // the limit of a day is in migration 070
const MAX_TRIES   = 5;               // as in migration 070

// Vercel's public keys and what its token must say. The project id never
// changes and cannot be chosen by others, unlike the names.
const VERCEL_KEYS    = createRemoteJWKSet(new URL("https://oidc.vercel.com/.well-known/jwks"));
const VERCEL_ISSUERS = ["https://oidc.vercel.com", "https://oidc.vercel.com/noukists-projects"];
const VERCEL_PROJECT = "prj_i4783yYXbLiBJRtsV7E6J4GchdJc";

interface Row {
  id: string; user_id: string; title: string; body: string; link: string | null;
  kind: string | null; booking_id: string | null; // migration 027
  attempts: number;                               // this one included (070)
}
interface Booking {
  booking_date: string; start_time: string | null; arrival_minutes: number | null; /* 132 */ services: { name?: string }[] | null; customer_name: string | null;
  status: string; proposed_by: string | null; response_deadline: string | null; confirmed_at: string | null;
  decline_reason: string | null; cancel_reason: string | null;
  customers: { display_name: string | null } | null;
  professionals: { user_id: string | null; first_name: string | null; last_name: string | null } | null;
}

/** What happened, for the email: who the other person is, when, for what */
async function bookingDetails(supabase: SupabaseClient, row: Row): Promise<Details | null> {
  if (!row.booking_id) return null;
  const { data: b, error } = await supabase
    .from("bookings")
    .select("booking_date, start_time, arrival_minutes, services, customer_name, status, proposed_by, response_deadline, confirmed_at, decline_reason, cancel_reason, " +
      "customers(display_name), professionals(user_id, first_name, last_name)")
    .eq("id", row.booking_id)
    .maybeSingle<Booking>();
  // Without the facts the email still goes out, in its plain form
  if (error) console.error("[email] booking not read:", error.message);
  if (!b) return null;

  // Some kinds go to both sides, so the reader decides, not the kind
  const toProfessional = b.professionals?.user_id === row.user_id;
  const pro = [b.professionals?.first_name, b.professionals?.last_name].filter(Boolean).join(" ");
  const services = Array.isArray(b.services) ? b.services.map((s) => s?.name).filter(Boolean) : [];
  return {
    person:  toProfessional ? b.customer_name?.trim() || b.customers?.display_name : pro,
    date:    b.booking_date,
    time:    b.start_time,
    arrival: b.arrival_minutes,
    service: services.join(", "),
    toProfessional,
    status:      b.status,
    proposal:    !!b.proposed_by,
    wasAccepted: !!b.confirmed_at,
    answerBy:    b.response_deadline,
    reason:      b.status === "declined" ? b.decline_reason : b.cancel_reason,
  };
}

/** For the welcome of a professional: until when it is free */
async function welcomeDetails(supabase: SupabaseClient, row: Row): Promise<Details> {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("ends_at, professionals!inner(user_id)")
    .eq("professionals.user_id", row.user_id)
    .order("ends_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ ends_at: string | null }>();
  if (error) console.error("[email] subscription not read:", error.message);
  return { toProfessional: true, freeUntil: data?.ends_at };
}

/** The key, only if the call comes from the live site; otherwise null */
async function keyFromSite(req: Request): Promise<string | null> {
  const key   = req.headers.get("x-resend-key");
  const proof = req.headers.get("x-vercel-proof");
  if (!key || !proof) return null;
  try {
    const { payload } = await jwtVerify(proof, VERCEL_KEYS, {
      issuer:     VERCEL_ISSUERS,
      audience:   "https://vercel.com/noukists-projects",
      algorithms: ["RS256"],
    });
    return payload.project_id === VERCEL_PROJECT && payload.environment === "production" ? key : null;
  } catch (err) {
    console.error("[email] token of Vercel refused:", err instanceof Error ? err.message : err);
    return null;
  }
}

type Result = "sent" | "failed" | "skipped"
  | "again"   // did not leave this time: the database gives it out again later
  | "stop";   // no more emails for now: nothing else will leave either

/** Sends what is waiting, one after the other. Which one, and how often it is tried: migration 070 */
async function sendWaiting(supabase: SupabaseClient, key: string) {
  for (let i = 0; i < PER_RUN; i++) {
    const { data, error } = await supabase.rpc("claim_notification_email");
    if (error) throw new Error(error.message);
    const row = (data as Row[])[0];
    if (!row) return;

    const result = await sendOne(supabase, row, key).catch((err): Result => {
      console.error("[email] not sent:", err instanceof Error ? err.message : err);
      return "again";
    });
    const { error: noteError } = await supabase.from("notifications").update(
      result === "stop" ? { email_status: "pending", email_attempts: row.attempts - 1 } // not the fault of this email
        : { email_status: result !== "again" ? result : row.attempts < MAX_TRIES ? "pending" : "failed" },
    ).eq("id", row.id);
    // It stays "sending", and is tried again: Resend knows its key and sends no second one
    if (noteError) console.error("[email] result not written:", noteError.message);
    if (result === "stop") return;
  }
}

/** What an answer of Resend other than "yes" means. The names: resend.com/docs/api-reference/errors */
function whatNow(status: number, name: string): Result {
  if (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") return "stop";
  if (name === "invalid_idempotent_request") return "sent"; // it left before, with slightly other words
  // 400 and 422: the email itself is wrong, and will be the next time too
  return status === 400 || status === 422 ? "failed" : "again";
}

async function sendOne(
  supabase: SupabaseClient, row: Row, key: string,
): Promise<Result> {
  const [account, off, customer, details] = await Promise.all([
    supabase.auth.admin.getUserById(row.user_id),
    supabase.from("email_unsubscribes").select("id").eq("user_id", row.user_id).limit(1),
    supabase.from("customers").select("language").eq("user_id", row.user_id).maybeSingle(),
    row.kind === "welcome_professional" ? welcomeDetails(supabase, row) : bookingDetails(supabase, row),
  ]);
  // Unsure whether the person said no: do not send
  if (off.error) throw new Error(off.error.message);

  if (account.error && account.error.status !== 404) throw new Error(account.error.message);

  const to = account.data.user?.email;
  if (!to || to.endsWith(".invalid") || (off.data.length > 0 && !ignoresSwitch(row.kind))) return "skipped";

  if (!stillTrue(row.kind, details)) return "skipped";

  return post(key, `notification/${row.id}`, to,
    notificationEmail({ ...row, details }, customer.data?.language === "en", { site: SITE, demo: SITE_IS_DEMO }));
}

/** Hands one email to Resend. `once`: a repeated call with it sends no second email */
async function post(key: string, once: string, to: string, email: { subject: string; text: string; html: string }): Promise<Result> {
  const res = await fetch("https://api.resend.com/emails", {
    method:  "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": once },
    body:    JSON.stringify({ from: SENDER, to: [to], ...email }),
    signal:  AbortSignal.timeout(10_000),
  });
  if (res.ok) return "sent";
  // The answer of the service names the reason; the address stays out of the log
  const reason = await res.text();
  console.error("[email] Resend answered", res.status, reason.slice(0, 200).replaceAll(to, "…"));
  let name = "";
  try { name = JSON.parse(reason).name ?? ""; } catch { /* not from Resend itself, e.g. a page of its network */ }
  return whatNow(res.status, name);
}

interface Alert {
  id: string; email: string; category_id: string; name_el: string; name_en: string | null;
  location: string; lat: number | null; lng: number | null; locale: string; attempts: number;
  stop_token: string; // for the link that stops these emails
}

/** "Notify me when one joins": people without an account, so not from notifications (migration 071) */
async function sendAlerts(supabase: SupabaseClient, key: string) {
  for (let i = 0; i < PER_RUN; i++) {
    const { data, error } = await supabase.rpc("claim_professional_alert");
    if (error) throw new Error(error.message);
    const a = (data as Alert[])[0];
    if (!a) return;

    // The search they made. The place is their own text, so it is only in the
    // address of the button: the words of the email are all ours
    const en     = a.locale === "en";
    const search = new URLSearchParams({ category: a.category_id });
    if (a.location) search.set("location", a.location);
    if (a.lat !== null && a.lng !== null) { search.set("lat", String(a.lat)); search.set("lng", String(a.lng)); }
    const email = notificationEmail({
      title: "", body: "", kind: "professional_found", link: `/services?${search}`,
      details: { service: (en && a.name_en) || a.name_el }, stop: `/stop/${a.stop_token}`,
    }, en, { site: SITE, demo: SITE_IS_DEMO });

    const result = await post(key, `alert/${a.id}`, a.email, email).catch((err): Result => {
      console.error("[alert] not sent:", err instanceof Error ? err.message : err);
      return "again";
    });
    if (result === "again") continue; // the database gives it out again later
    const change = result === "sent" ? { notified_at: new Date().toISOString() }
      : { email_attempts: result === "stop" ? a.attempts - 1 : MAX_TRIES }; // no fault of this one, or refused for good
    const { error: noteError } = await supabase.from("notification_requests").update(change).eq("id", a.id);
    if (noteError) console.error("[alert] result not written:", noteError.message);
    if (result === "stop") return;
  }
}

Deno.serve(async (req) => {
  const answer = (body: object, status = 200) => Response.json(body, { status });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  // Only the live site itself, or signed-in people. Neither chooses anything:
  // what is sent, and to whom, comes from the notifications that the database
  // wrote. The site calls without a person when the clock of the database asks.
  const siteKey = await keyFromSite(req);
  if (!siteKey) {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return answer({ error: "Unauthorized" }, 401);
  }

  // Phones first: they are quicker, and need no key of the mail service.
  // A problem there must not stop the emails.
  await sendWaitingPushes(supabase).catch((err) => {
    console.error("[push] run stopped:", err instanceof Error ? err.message : err);
  });

  const key = Deno.env.get("RESEND_API_KEY") || siteKey;
  if (!key) return answer({ ready: false });
  try {
    await sendWaiting(supabase, key);
    await sendAlerts(supabase, key);
  } catch (err) {
    console.error("[email] run stopped:", err instanceof Error ? err.message : err);
    return answer({ error: "Not sent" }, 500);
  }
  // No counts: they would tell a user about other people's emails
  return answer({ ready: true });
});
