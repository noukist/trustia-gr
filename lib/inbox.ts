// =============================================================
// lib/inbox.ts
// =============================================================
// Types and words of the shared inbox (migration 029), used by the
// server page and by the buttons.
// =============================================================

export type MessageStatus = "new" | "open" | "waiting" | "closed";

export interface InboxMessage {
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
export const MESSAGE_COLUMNS = "id, name, email, subject, message, locale, status, assigned_to, assigned_name, created_at, last_activity_at";

export interface InboxEntry {
  id:          string;
  kind:        "in" | "out" | "note" | "event";
  author_name: string | null;
  body:        string;
  created_at:  string;
}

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
