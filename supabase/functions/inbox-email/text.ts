// =============================================================
// supabase/functions/inbox-email/text.ts
// =============================================================
// Everything about the words and addresses of an email, without any
// call to the outside, so that it can be tested alone.
// =============================================================

const DOMAIN = "trustia.gr";
/** info@ and support@, also with something after a plus: info+<conversation>@ */
const SHARED = new RegExp(`^(info|support)(\\+[^@]*)?@${DOMAIN.replace(".", "\\.")}$`);

/** "Μαρία <Maria@Example.com>" → name and address */
export function parseAddress(value: string): { name: string; address: string } {
  const match = value.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/s);
  const name  = (match?.[1] ?? "").replace(/^"(.*)"$/s, "$1").replace(/\\(.)/g, "$1").trim();
  return { name, address: (match?.[2] ?? value).trim().toLowerCase() };
}

/**
 * May this email be seen by the whole team? Only if it was sent to info@ or
 * support@ and to no other address of ours. admin@ above all: whoever reads
 * its password reset email becomes Global admin.
 */
export function isShared(recipients: string[]): boolean {
  const ours = recipients.map((r) => parseAddress(r).address).filter((a) => a.endsWith(`@${DOMAIN}`));
  return ours.length > 0 && ours.every((a) => SHARED.test(a));
}

/** Our own emails, for example a booking notice to info@: they would go round in circles */
export const isOurs = (from: string): boolean => new RegExp(`@([^@]+\\.)?${DOMAIN.replace(".", "\\.")}$`).test(parseAddress(from).address);

/** Where a customer's reply goes. It names the conversation. */
export const replyAddress = (thread: string): string => `Trustia <info+${thread.replaceAll("-", "")}@${DOMAIN}>`;

/** The conversation named in an address of the kind above */
export function threadOf(recipients: string[]): string | null {
  for (const r of recipients) {
    const m = parseAddress(r).address.match(/^info\+([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})@/);
    if (m) return m.slice(1).join("-");
  }
  return null;
}

/** The <…> ids inside In-Reply-To and References */
export const messageIds = (...headers: (string | undefined | null)[]): string[] =>
  [...new Set(headers.flatMap((h) => h?.match(/<[^<>\s]+>/g) ?? []))].slice(-30);

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", middot: "·", bull: "•", copy: "©" };

/** For emails that carry only HTML. The result is always shown as plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+/g, " ")
    // Where a link leads matters when its words are something else
    .replace(/<a\b[^>]*?href\s*=\s*["'](https?:[^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi, (_, url, words) => {
      const plain = words.replace(/<[^>]*>/g, "").trim();
      return !plain || plain === url ? url : `${plain} (${url})`;
    })
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|ul|ol|table|blockquote)\s*>/gi, "\n")
    .replace(/<\/t[dh]\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (all, dec, hex, name) => {
      if (name) return NAMED[name.toLowerCase()] ?? all;
      const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The database cannot store this one character */
export const clean = (text: string): string => text.replaceAll("\u0000", "").replace(/\r\n?/g, "\n");

export interface Outgoing {
  thread: string; to: string; subject: string; body: string; locale: string | null;
  quoteName: string | null; quoteBody: string | null; quoteAt: string | null;
  inReplyTo: string | null; references: string[];
}

const escape = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** An answer of a person, so it looks like one: words, no pictures, no buttons */
export function answerEmail(mail: Outgoing) {
  const english = mail.locale === "en";
  // A line break in a subject could add headers of its own
  const subject = mail.subject.replace(/\s+/g, " ").trim() || "Trustia.gr";
  const quoted  = (mail.quoteBody ?? "").slice(0, 3000);
  const when    = mail.quoteAt
    ? new Date(mail.quoteAt).toLocaleString(english ? "en-GB" : "el-GR", { timeZone: "Europe/Athens", dateStyle: "short", timeStyle: "short" })
    : "";
  const intro   = english ? `On ${when}, ${mail.quoteName ?? ""} wrote:` : `Στις ${when}, ${mail.quoteName ?? ""} έγραψε:`;
  const lines   = (s: string) => escape(s).replaceAll("\n", "<br>");

  return {
    subject: /^(re|απ|σχετ)\s*:/i.test(subject) ? subject : `Re: ${subject}`,
    text: `${mail.body}\n\n--\nTrustia\nhttps://www.trustia.gr\n${quoted ? `\n${intro}\n${quoted.split("\n").map((l) => `> ${l}`).join("\n")}\n` : ""}`,
    html: `<!doctype html><html lang="${english ? "en" : "el"}"><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;">`
      + `<div>${lines(mail.body)}</div>`
      + `<p style="margin:24px 0 0;font-size:14px;"><b>Trustia</b><br><a href="https://www.trustia.gr" style="color:#1F6E6E;">www.trustia.gr</a></p>`
      + (quoted ? `<p style="margin:24px 0 8px;font-size:13px;">${escape(intro)}</p><blockquote style="margin:0;padding:0 0 0 12px;border-left:3px solid #CCCCCC;font-size:14px;">${lines(quoted)}</blockquote>` : "")
      + `</body></html>`,
  };
}
