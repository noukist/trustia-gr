// =============================================================
// lib/email/notifications.ts
// =============================================================
// Sends the notifications of the site as emails too.
//
// HOW IT WORKS
//   The database writes a notification (migrations 010, 024) with
//   email_status = 'pending' (025). Right after an action that causes
//   one, the server calls sendNotificationEmails(), which takes every
//   recent pending notification, sends it and notes the result.
//
// WHO GETS NONE
//   • anyone who switched the emails off (a row in email_unsubscribes)
//   • made-up accounts (…@example.invalid)
//
// SETTINGS (server only)
//   RESEND_API_KEY   from resend.com. Without it nothing is sent.
//   EMAIL_FROM       e.g. "Trustia <info@trustia.gr>". Until the domain
//                    is verified at Resend, leave it out: the test
//                    sender reaches only the owner of the Resend account.
//   SUPABASE_SERVICE_ROLE_KEY   to read the addresses
//
// SERVER ONLY: never import this in a client component.
// =============================================================

import { createServiceClient } from "@/lib/supabase/service";
import { SITE_IS_DEMO } from "@/lib/demo";

const SITE        = "https://www.trustia.gr";
const TEST_SENDER = "Trustia <onboarding@resend.dev>";
const PER_RUN     = 20;              // the free plan allows 100 a day
const MAX_AGE_MS  = 24 * 3600_000;   // an older notification is no longer news

interface Row { id: string; user_id: string; title: string; body: string; link: string | null }

/** Text from people (names, notes) must never become HTML */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The email itself, in the language of the person */
export function notificationEmail(row: Pick<Row, "title" | "body" | "link">, en: boolean) {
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

export type EmailRun = { sent: number; failed: number; skipped: number; missing?: "RESEND_API_KEY" | "SUPABASE_SERVICE_ROLE_KEY" };

/** Never throws: an email problem must not break the booking itself */
export async function sendNotificationEmails(): Promise<EmailRun> {
  const run: EmailRun = { sent: 0, failed: 0, skipped: 0 };
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ...run, missing: "RESEND_API_KEY" };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ...run, missing: "SUPABASE_SERVICE_ROLE_KEY" };

  try {
    const supabase = createServiceClient();
    const { data: waiting, error } = await supabase
      .from("notifications")
      .select("id")
      .eq("email_status", "pending")
      .gte("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
      .order("created_at")
      .limit(PER_RUN);
    if (error) throw new Error(error.message);

    for (const { id } of waiting ?? []) {
      // Take it first: if two servers run at once, only one gets the row back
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
      run[status] += 1;
      await supabase.from("notifications").update({ email_status: status }).eq("id", id);
    }
  } catch (err) {
    console.error("[email] run stopped:", err instanceof Error ? err.message : err);
  }
  return run;
}

async function sendOne(
  supabase: ReturnType<typeof createServiceClient>, row: Row, key: string,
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
      from: process.env.EMAIL_FROM || TEST_SENDER,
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
