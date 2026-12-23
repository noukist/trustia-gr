// =============================================================
// supabase/functions/send-notification-emails/index.ts
// =============================================================
// Sends the notifications of the site as emails too. Runs at Supabase
// (Edge Function, Deno), not at Vercel, because it needs to read the
// addresses: the key for that is already here and never leaves.
//
// HOW IT WORKS
//   The database writes a notification (migrations 010, 024) with
//   email_status = 'pending' (025). Right after an action that causes
//   one, the site calls this function (lib/email/notifications.ts). It
//   takes every recent pending notification, sends it, notes the result.
//
// WHO GETS NONE
//   • anyone who switched the emails off (a row in email_unsubscribes)
//   • made-up accounts (…@example.invalid)
//
// THE KEY OF RESEND
//   Resend's integration keeps it on Vercel. The site passes it with each
//   call, plus the token Vercel gives to every request. We accept a key only
//   when that token proves the call comes from the live Trustia project:
//   with a key of their own, a stranger could read addresses in their log.
//   A secret RESEND_API_KEY here, if there is one, is used instead.
//
// DEPLOY: with the Supabase tools, verify_jwt off because the function checks
// the person itself. A merge on GitHub does not deploy it.
// =============================================================

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6";

// Keep in step with SITE_IS_DEMO in lib/demo.ts
const SITE_IS_DEMO = true;

const SITE        = "https://www.trustia.gr";
const SENDER      = "Trustia <info@trustia.gr>"; // trustia.gr is verified at Resend
const PER_RUN     = 20;              // the free plan allows 100 a day
const MAX_AGE_MS  = 24 * 3600_000;   // an older notification is no longer news

// Vercel's public keys and what its token must say. The project id never
// changes and cannot be chosen by others, unlike the names.
const VERCEL_KEYS    = createRemoteJWKSet(new URL("https://oidc.vercel.com/.well-known/jwks"));
const VERCEL_ISSUERS = ["https://oidc.vercel.com", "https://oidc.vercel.com/noukists-projects"];
const VERCEL_PROJECT = "prj_i4783yYXbLiBJRtsV7E6J4GchdJc";

interface Row { id: string; user_id: string; title: string; body: string; link: string | null }

/** Text from people (names, notes) must never become HTML */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The email itself, in the language of the person */
function notificationEmail(row: Pick<Row, "title" | "body" | "link">, en: boolean) {
  const say  = (greek: string, english: string) => (en ? english : greek);
  // Only links inside the site
  const path = row.link?.startsWith("/") && !row.link.startsWith("//") ? row.link : "/my-bookings";
  const url  = `${SITE}${en ? "/en" : ""}${path}`;
  const settings = `${SITE}${en ? "/en" : ""}${path.startsWith("/dashboard") ? "/dashboard?tab=bookings" : "/my-bookings"}#booking-emails`;
  const demo = SITE_IS_DEMO
    ? say("Το Trustia είναι ακόμα σε demo. Το ραντεβού δεν είναι πραγματικό.", "Trustia is still a demo. This is not a real appointment.")
    : "";
  const why  = say("Το λαμβάνεις επειδή έχεις ανοιχτά τα email για τις κρατήσεις σου.", "You get this because emails about your bookings are on.");
  const off  = say("Αλλαγή ρύθμισης", "Change this setting");
  const open = say("Δες το στο Trustia", "See it on Trustia");

  return {
    subject: row.title,
    text: [row.title, row.body, `${open}: ${url}`, demo, `${why} ${off}: ${settings}`].filter(Boolean).join("\n\n"),
    // Email programs ignore CSS variables, so the brand colours are written out here
    html: `<!doctype html><html lang="${en ? "en" : "el"}"><body style="margin:0;padding:24px 12px;background:#F9FAFB;font-family:Arial,Helvetica,sans-serif;color:#1F2937">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#fff;border:1px solid #E5E7EB;border-radius:14px">
<p style="margin:0 0 20px;font-size:20px;font-weight:bold;color:#1A6E6E">trustia.gr</p>
<h1 style="margin:0 0 10px;font-size:19px;line-height:1.35">${escapeHtml(row.title)}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.6">${escapeHtml(row.body)}</p>
<a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 22px;background:#1A6E6E;color:#fff;border-radius:10px;font-size:15px;font-weight:bold;text-decoration:none">${open}</a>
${demo ? `<p style="margin:22px 0 0;padding:12px 14px;background:#FDF6E3;border-radius:10px;font-size:13px;line-height:1.5">${demo}</p>` : ""}
<p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:#6B7280">${why} <a href="${escapeHtml(settings)}" style="color:#1A6E6E">${off}</a></p>
</div></body></html>`,
  };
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

/** Sends what is waiting, one after the other */
async function sendWaiting(supabase: SupabaseClient, key: string) {
  const { data: waiting, error } = await supabase
    .from("notifications")
    .select("id")
    .eq("email_status", "pending")
    .gte("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
    .order("created_at")
    .limit(PER_RUN);
  if (error) throw new Error(error.message);

  for (const { id } of waiting ?? []) {
    // Take it first: if two calls run at once, only one gets the row back
    const { data: row, error: takeError } = await supabase
      .from("notifications")
      .update({ email_status: "sending" })
      .eq("id", id)
      .eq("email_status", "pending")
      .select("id, user_id, title, body, link")
      .maybeSingle<Row>();
    if (takeError) throw new Error(takeError.message);
    if (!row) continue;

    const status = await sendOne(supabase, row, key).catch((err) => {
      console.error("[email] not sent:", err instanceof Error ? err.message : err);
      return "failed" as const;
    });
    await supabase.from("notifications").update({ email_status: status }).eq("id", id);
  }
}

async function sendOne(
  supabase: SupabaseClient, row: Row, key: string,
): Promise<"sent" | "failed" | "skipped"> {
  const [account, off, customer] = await Promise.all([
    supabase.auth.admin.getUserById(row.user_id),
    supabase.from("email_unsubscribes").select("id").eq("user_id", row.user_id).limit(1),
    supabase.from("customers").select("language").eq("user_id", row.user_id).maybeSingle(),
  ]);
  // Unsure whether the person said no: do not send
  if (off.error) throw new Error(off.error.message);

  const to = account.data.user?.email;
  if (!to || to.endsWith(".invalid") || off.data.length > 0) return "skipped";

  const res = await fetch("https://api.resend.com/emails", {
    method:  "POST",
    headers: {
      Authorization:     `Bearer ${key}`,
      "Content-Type":    "application/json",
      "Idempotency-Key": `notification/${row.id}`, // a repeated call sends no second email
    },
    body: JSON.stringify({
      from: SENDER,
      to:   [to],
      ...notificationEmail(row, customer.data?.language === "en"),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return "sent";
  // The answer of the service names the reason; the address stays out of the log
  console.error("[email] Resend answered", res.status, (await res.text()).slice(0, 200).replaceAll(to, "…"));
  return "failed";
}

Deno.serve(async (req) => {
  const answer = (body: object, status = 200) => Response.json(body, { status });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  // Signed-in people only. They choose nothing: what is sent, and to whom,
  // comes from the notifications that the database wrote.
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const { data: { user } } = await supabase.auth.getUser(token);
  if (!user) return answer({ error: "Unauthorized" }, 401);

  const key = Deno.env.get("RESEND_API_KEY") || await keyFromSite(req);
  if (!key) return answer({ ready: false });
  try {
    await sendWaiting(supabase, key);
  } catch (err) {
    console.error("[email] run stopped:", err instanceof Error ? err.message : err);
    return answer({ error: "Not sent" }, 500);
  }
  // No counts: they would tell a user about other people's emails
  return answer({ ready: true });
});
