// =============================================================
// supabase/functions/inbox-email/text.ts
// =============================================================
// Everything about the words and addresses of an email, without any
// call to the outside, so that it can be tested alone.
// =============================================================

const DOMAIN = "trustia.gr";
/** info@ and support@, also with something after a plus: info+<conversation>@ */
const SHARED = new RegExp(`^(info|support)(\\+[^@]*)?@${DOMAIN.replace(".", "\\.")}$`);

/**
 * "Μαρία <Maria@Example.com>" → name and address.
 * Without a pattern over the whole text on purpose: anybody can send us any
 * header, and some patterns need minutes for a few thousand spaces.
 */
export function parseAddress(value: string): { name: string; address: string } {
  const all   = value.trim();
  const start = all.endsWith(">") ? all.lastIndexOf("<") : -1;
  const inner = start < 0 ? "" : all.slice(start + 1, -1);
  if (!inner || inner.includes(">")) return { name: "", address: all.toLowerCase() };
  let name = all.slice(0, start).trim();
  if (name.length > 1 && name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1);
  return { name: name.replace(/\\(.)/g, "$1").trim(), address: inner.trim().toLowerCase() };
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

/** What is inside these is not for reading */
const SKIPPED = new Set(["style", "script", "head", "title"]);
/** After these a new line starts */
const BLOCKS  = new Set(["p", "div", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "blockquote"]);

/**
 * For emails that carry only HTML. The result is always shown as plain text.
 *
 * Goes through the text once, from tag to tag. Whatever is not closed ends
 * the search instead of starting it again, so that an email made to be slow
 * takes no longer than any other of its size.
 */
export function htmlToText(html: string): string {
  const all   = html.slice(0, 500_000).replace(/\s+/g, " "); // the inbox keeps 10,000 letters
  const out: string[] = [];
  let link: { url: string; from: number } | null = null;

  for (let i = 0; i < all.length;) {
    const open = all.indexOf("<", i);
    if (open < 0) { out.push(all.slice(i)); break; }
    out.push(all.slice(i, open));

    if (all.startsWith("<!--", open)) {
      const end = all.indexOf("-->", open + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    const close = all.indexOf(">", open);
    if (close < 0) { out.push(all.slice(open)); break; }
    const tag  = all.slice(open + 1, close);
    const name = tag.match(/^\/?[a-z][a-z0-9]*/i)?.[0].toLowerCase() ?? "";
    i = close + 1;

    if (SKIPPED.has(name)) {
      const end = new RegExp(`</${name}`, "gi");
      end.lastIndex = i;
      const found = end.exec(all);
      if (!found) break;
      i = found.index; // its closing tag is an ordinary tag without a meaning here
    } else if (name === "a") {
      const url = tag.match(/ href ?= ?["'](https?:[^"']+)/i)?.[1];
      link = url ? { url, from: out.length } : null;
    } else if (name === "/a" && link) {
      // Where a link leads matters when its words are something else
      const plain = out.splice(link.from).join("").trim();
      out.push(!plain || plain === link.url ? link.url : `${plain} (${link.url})`);
      link = null;
    } else if (name === "li") out.push("\n• ");
    else if (name === "br" || name === "hr" || (name[0] === "/" && BLOCKS.has(name.slice(1)))) out.push("\n");
    else if (name === "/td" || name === "/th") out.push(" ");
  }

  return out.join("")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w{1,10}));/gi, (all, dec, hex, name) => {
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
