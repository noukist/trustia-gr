// =============================================================
// supabase/functions/inbox-email/index.ts
// =============================================================
// The post office of the shared inbox in the admin. Three jobs:
//
//   1. Resend calls (header svix-signature)
//        email.received    an email to info@ or support@ goes to the inbox
//        email.bounced …   one of our answers did not arrive: note it
//   2. The site calls with { entry }             send this answer
//   3. The site calls with { email, attachment } a link to download a file
//
// WHO MAY
//   1. only Resend: every call is signed with RESEND_WEBHOOK_SECRET
//   2, 3. the person who is signed in, with their own rights: the database
//        decides (migrations 028, 040), this function has no list of its own
//
// SECRETS (Supabase, Edge Functions, Secrets)
//   RESEND_INBOX_KEY       a key with full access: the one that the site
//                          uses for sending cannot read received emails
//   RESEND_WEBHOOK_SECRET  Resend shows it when the webhook is made
//
// FILES are not copied. They stay at Resend, and a link that works for a
// short time is made when somebody asks for one.
//
// DEPLOY: both files, with the Supabase tools, verify_jwt off because Resend
// has no token of ours. A merge on GitHub does not deploy it.
// =============================================================

import { createClient } from "npm:@supabase/supabase-js@2";
import { Webhook } from "npm:svix@1";
import { answerEmail, clean, htmlToText, isOurs, isShared, messageIds, type Outgoing, parseAddress, replyAddress, threadOf } from "./text.ts";

const SENDER = "Trustia <info@trustia.gr>"; // trustia.gr is verified at Resend
// The second address exists only for tests on a copy
const RESEND = Deno.env.get("RESEND_API_URL") ?? "https://api.resend.com";
const UUID   = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const answer = (body: object, status = 200) => Response.json(body, { status });

function resend(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${RESEND}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_INBOX_KEY")}`, ...init.headers },
    signal:  AbortSignal.timeout(10_000), // Resend waits 15 s for our answer
  });
}

/** Full rights in the database. Only for what no person may do. */
const asService = () => createClient(
  Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

/** The rights of whoever pressed the button */
const asCaller = (req: Request) => createClient(
  Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
);

// ── 1. Resend calls ───────────────────────────────────────────

interface ReceivedEmail {
  id: string; from: string; to: string[]; cc: string[] | null; bcc: string[] | null; received_for?: string[];
  subject: string | null; message_id: string; text: string | null; html: string | null;
  headers: Record<string, string> | null;
  authentication?: { dmarc?: string } | null;
  attachments?: { id: string; filename: string | null; content_type: string; size: number | null; content_disposition: string | null }[];
}

async function fromResend(req: Request): Promise<Response> {
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  // 503, so that Resend tries again later and nothing is lost meanwhile
  if (!secret || !Deno.env.get("RESEND_INBOX_KEY")) return answer({ error: "Not set up" }, 503);

  let event: { type: string; data: Record<string, unknown> };
  try {
    event = new Webhook(secret).verify(await req.text(), Object.fromEntries(req.headers)) as typeof event;
  } catch {
    return answer({ error: "Bad signature" }, 401);
  }

  if (event.type === "email.received") return await receive(event.data as unknown as Omit<ReceivedEmail, "id"> & { email_id: string });

  if (["email.bounced", "email.failed", "email.suppressed"].includes(event.type)) {
    // Set when we sent it. The other emails of the site do not have it.
    const entry = (event.data.tags as Record<string, string> | undefined)?.inbox_entry;
    if (entry && UUID.test(entry)) {
      const { error } = await asService().rpc("inbox_delivered", { p_entry: entry, p_result: "bounced" });
      if (error) throw new Error(error.message);
    }
  }
  return answer({ ok: true });
}

async function receive(news: Omit<ReceivedEmail, "id"> & { email_id: string }): Promise<Response> {
  const everyone = (m: Pick<ReceivedEmail, "to" | "cc" | "bcc" | "received_for">) =>
    [m.to, m.cc, m.bcc, m.received_for].flatMap((list) => list ?? []);
  // Before anything of it is read: this one is not for the team
  if (!isShared(everyone(news)) || isOurs(news.from)) {
    console.log("[inbox] left at Resend, not for the inbox:", news.email_id);
    return answer({ ok: true });
  }

  const res = await resend(`/emails/receiving/${encodeURIComponent(news.email_id)}`);
  if (!res.ok) throw new Error(`email not read, Resend answered ${res.status}`);
  const mail = await res.json() as ReceivedEmail;
  if (!isShared(everyone(mail)) || isOurs(mail.from)) return answer({ ok: true });

  const header   = (name: string) => mail.headers?.[name];
  const from     = parseAddress(mail.from);
  // Pictures inside the text (logos of a signature) are not files that somebody sent
  const files    = (mail.attachments ?? []).filter((a) => a.content_disposition !== "inline" || !a.content_type?.startsWith("image/"));
  const autoSent = header("auto-submitted");

  const { data, error } = await asService().rpc("inbox_receive", {
    p_email_id:    mail.id,
    p_from:        from.address,
    p_name:        clean(from.name),
    p_subject:     clean(mail.subject ?? ""),
    p_body:        clean(mail.text?.trim() ? mail.text : htmlToText(mail.html ?? "")),
    p_message_id:  mail.message_id,
    p_thread:      threadOf(everyone(mail)),
    p_references:  messageIds(header("in-reply-to"), header("references")),
    p_attachments: files.map((a) => ({ id: a.id, name: clean(a.filename || "αρχείο"), type: a.content_type, size: a.size })),
    p_suspicious:  mail.authentication?.dmarc === "fail",
    p_automatic:   !!autoSent && autoSent.trim().toLowerCase() !== "no",
  });
  if (error) throw new Error(error.message);
  console.log("[inbox] received:", data);
  return answer({ ok: true });
}

// ── 2. Send an answer ─────────────────────────────────────────

async function send(req: Request, entry: string): Promise<Response> {
  if (!Deno.env.get("RESEND_INBOX_KEY")) return answer({ result: "not_ready" });

  const { data, error } = await asCaller(req).rpc("inbox_take_outgoing", { p_entry: entry });
  if (error) return answer({ result: error.message === "not_waiting" ? "not_waiting" : "not_allowed" });
  const mail = data as Outgoing;

  let result: "sent" | "failed" | "daily_limit" = "failed";
  try {
    // Made-up accounts have no mailbox
    if (!mail.to.endsWith(".invalid")) {
      const res = await resend("/emails", {
        method:  "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `inbox/${entry}` },
        body: JSON.stringify({
          from:     SENDER,
          to:       [mail.to],
          reply_to: replyAddress(mail.thread),
          ...answerEmail(mail),
          headers:  mail.inReplyTo ? { "In-Reply-To": mail.inReplyTo, References: mail.references.slice(-20).join(" ") } : undefined,
          tags:     [{ name: "inbox_entry", value: entry }],
        }),
      });
      if (res.ok) result = "sent";
      else {
        const why = await res.text();
        if (res.status === 429 && why.includes("quota")) result = "daily_limit";
        console.error("[inbox] Resend answered", res.status, why.slice(0, 200).replaceAll(mail.to, "…"));
      }
    }
  } catch (err) {
    console.error("[inbox] not sent:", err instanceof Error ? err.message : err);
  }

  const { error: noteError } = await asService().rpc("inbox_delivered", { p_entry: entry, p_result: result === "sent" ? "sent" : "failed" });
  if (noteError) console.error("[inbox] result not saved:", noteError.message);
  return answer({ result });
}

// ── 3. A file ─────────────────────────────────────────────────

async function file(req: Request, email: string, attachment: string): Promise<Response> {
  // Found only if the caller may read the inbox, and only a file that we listed
  const caller = asCaller(req);
  const listed = [{ id: attachment }];
  const [first, later] = await Promise.all(["contact_messages", "contact_message_entries"].map((table) =>
    caller.from(table).select("id").eq("email_id", email).contains("attachments", JSON.stringify(listed)).maybeSingle()));
  if (!first.data && !later.data) return answer({ error: "Not found" }, 404);

  const res = await resend(`/emails/receiving/${email}/attachments/${attachment}`);
  if (!res.ok) {
    console.error("[inbox] file not found at Resend:", res.status);
    return answer({ error: "Gone" }, 410);
  }
  return answer({ url: (await res.json()).download_url });
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return answer({ error: "Not found" }, 404);
    if (req.headers.has("svix-signature")) return await fromResend(req);

    const body = await req.json().catch(() => null);
    if (UUID.test(body?.entry)) return await send(req, body.entry);
    if (UUID.test(body?.email) && UUID.test(body?.attachment)) return await file(req, body.email, body.attachment);
    return answer({ error: "Bad request" }, 400);
  } catch (err) {
    // For Resend this means: try again
    console.error("[inbox] stopped:", err instanceof Error ? err.message : err);
    return answer({ error: "Failed" }, 500);
  }
});
