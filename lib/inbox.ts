// =============================================================
// lib/inbox.ts
// =============================================================
// Types and words of the shared inbox (migrations 029, 040), used by the
// server page and by the buttons.
// =============================================================

export type MessageStatus = "new" | "open" | "waiting" | "closed";

/** A file of an email. It stays at Resend, see app/api/inbox/file. */
export interface InboxFile { id: string; name: string; type: string | null; size: number | null }

/** What emails have and messages of the form do not */
interface FromEmail {
  email_id:    string | null;
  attachments: InboxFile[];
  /** The sender's address is probably false */
  suspicious:  boolean;
}

export interface InboxMessage extends FromEmail {
  id:               string;
  name:             string;
  email:            string;
  subject:          string;
  message:          string;
  locale:           string;
  status:           MessageStatus;
  assigned_to:      string | null;
  assigned_name:    string | null;
  created_at:       string;
  last_activity_at: string;
}
export const MESSAGE_COLUMNS = "id, name, email, subject, message, locale, status, assigned_to, assigned_name, created_at, last_activity_at, email_id, attachments, suspicious";

export type Delivery = "pending" | "sending" | "sent" | "failed" | "bounced";

export interface InboxEntry extends FromEmail {
  id:          string;
  kind:        "in" | "out" | "note" | "event";
  author_name: string | null;
  body:        string;
  created_at:  string;
  /** Only when somebody else wrote than who started the conversation */
  sender:      string | null;
  /** null also for old answers, which left from a person's own mailbox */
  delivery:    Delivery | null;
  delivery_at: string | null;
}
export const ENTRY_COLUMNS = "id, kind, author_name, body, created_at, email_id, attachments, suspicious, sender, delivery, delivery_at";

/** The lists of the inbox, in the order of the buttons */
export const BOXES = { new: "Νέα", mine: "Δικά μου", open: "Σε εξέλιξη", closed: "Κλειστά" } as const;
export type Box = keyof typeof BOXES;
export const INBOX_PER_PAGE = 30;

export const STATUS_LABEL: Record<MessageStatus, string> = {
  new: "Νέο", open: "Ανοιχτό", waiting: "Απαντήθηκε", closed: "Κλειστό",
};

export const EVENTS: Record<string, string> = {
  claimed: "το ανέλαβε", taken_over: "το πήρε από συνάδελφο", released: "το άφησε για άλλον", closed: "το έκλεισε", open: "το άνοιξε ξανά",
};

export const when = (iso: string): string =>
  new Date(iso).toLocaleString("el-GR", { timeZone: "Europe/Athens", dateStyle: "short", timeStyle: "short" });

export const DELIVERY_LABEL: Record<Delivery, string> = {
  pending: "δεν έχει σταλεί",
  sending: "στέλνεται",
  sent:    "στάλθηκε",
  failed:  "δεν στάλθηκε",
  bounced: "δεν παραδόθηκε, έλεγξε τη διεύθυνση",
};

/** Sending that takes longer than this was interrupted (the same limit as in migration 040) */
export const canSendAgain = (e: Pick<InboxEntry, "delivery" | "delivery_at">): boolean =>
  e.delivery === "pending" || e.delivery === "failed"
  || (e.delivery === "sending" && Date.now() - Date.parse(e.delivery_at ?? "") > 120_000);

// Where an email program starts to repeat the earlier emails. Gmail breaks
// this line in two when it is long.
const QUOTE = /^(?:[ \t]*(?:On|Στις|Την?)[ \t](?:.*\n){0,2}?.*(?:wrote|έγραψε):?[ \t]*$|[ \t]*-{2,}[ \t]*(?:Original Message|Αρχικό μήνυμα|Forwarded message)[ \t]*-{2,}|_{10,}[ \t]*$|>.*\n>.*)/im;

/** The new words, and the repeated ones that the page folds away */
export function splitQuote(text: string): [words: string, quote: string] {
  const at = text.search(QUOTE);
  // An email that is nothing but a quote is shown whole
  if (at < 0 || !text.slice(0, at).trim()) return [text, ""];
  return [text.slice(0, at).trimEnd(), text.slice(at).trim()];
}

export const fileSize = (bytes: number | null): string =>
  bytes === null ? "" : bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`;
