// =============================================================
// components/admin/InboxTab.tsx
// =============================================================
// Admin tab "Εισερχόμενα": the messages of the contact form and the emails
// to info@ and support@, shared by everybody who answers. A list on the left and the open message on the
// right; on phones one of the two at a time.
//
// Everything a visitor wrote is shown as plain text, never as HTML, also
// when the email was HTML.
// =============================================================

import { ArrowLeft, Paperclip, TriangleAlert } from "lucide-react";
import InboxActions, { InboxRefresh, SendAgain } from "@/components/admin/InboxActions";
import Pager from "@/components/ui/Pager";
import { Link } from "@/i18n/navigation";
import { BOXES, canSendAgain, DELIVERY_LABEL, EVENTS, fileSize, INBOX_PER_PAGE, splitQuote, STATUS_LABEL, when, type Box, type InboxEntry, type InboxMessage } from "@/lib/inbox";

const EMPTY: Record<Box, string> = {
  new:    "Κανένα νέο μήνυμα.",
  mine:   "Δεν έχεις αναλάβει κάποιο μήνυμα.",
  open:   "Κανένα μήνυμα σε εξέλιξη.",
  closed: "Κανένα κλειστό μήνυμα ακόμα.",
};

/** The words of a customer: the repeated earlier emails folded, the files under them */
function FromCustomer({ text, mail }: { text: string; mail: Pick<InboxMessage, "email_id" | "attachments" | "suspicious"> }) {
  const [words, quote] = splitQuote(text);
  return (
    <>
      {mail.suspicious && (
        <p style={{ display: "flex", gap: "0.5rem", margin: "0.375rem 0", fontSize: "0.875rem", fontWeight: 600, lineHeight: 1.5, color: "var(--color-danger)" }}>
          <TriangleAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "0.125rem" }} />
          Ίσως δεν το έστειλε αυτή η διεύθυνση. Μην ανοίξεις συνδέσμους ή αρχεία και μη δώσεις στοιχεία.
        </p>
      )}
      <p className="inbox-text">{words}</p>
      {quote && <details className="inbox-quote"><summary>Προηγούμενα μηνύματα</summary><p className="inbox-text">{quote}</p></details>}
      {mail.attachments.length > 0 && (
        <ul className="inbox-files">
          {mail.attachments.map((f) => (
            <li key={f.id}>
              {/* Not a page of the site but a download, so a plain link */}
              <a href={`/api/inbox/file?email=${mail.email_id}&file=${f.id}`} target="_blank" rel="noreferrer"><Paperclip size={15} aria-hidden="true" /> {f.name}</a>{" "}
              <span className="inbox-muted">{fileSize(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function InboxTab({ rows, counts, total, box, page, open, entries, others, me, canReply }: {
  rows:     InboxMessage[];
  /** How many each list holds; the closed ones are not counted */
  counts:   Partial<Record<Box, number>>;
  total:    number;
  box:      Box;
  page:     number;
  /** The open message, "gone" when its link leads nowhere */
  open:     InboxMessage | "gone" | null;
  entries:  InboxEntry[];
  /** Other messages from the same email */
  others:   InboxMessage[];
  me:       string;
  canReply: boolean;
}) {
  const href = (b: Box, n = 1, id?: string) => `/admin?tab=inbox&box=${b}${n > 1 ? `&page=${n}` : ""}${id ? `&m=${id}` : ""}`;

  return (
    <div className={open ? "inbox inbox-reading" : "inbox"}>
      <InboxRefresh />
      <style>{`
        .inbox-boxes { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0 0 1.25rem; }
        .inbox-boxes a { padding: 0.375rem 0.875rem; border: 1.5px solid var(--color-border); border-radius: 99px; background: var(--color-bg-elevated); color: var(--color-text); font-size: 0.8125rem; font-weight: 600; text-decoration: none; }
        .inbox-boxes a[aria-current] { background: var(--color-primary-fill); border-color: var(--color-primary); color: #fff; }
        .inbox-cols { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; align-items: start; }
        .inbox-card { min-width: 0; background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; }
        .inbox-list { margin: 0; padding: 0; list-style: none; border-radius: 11px; overflow: hidden; }
        .inbox-list li + li { border-top: 1px solid var(--color-border); }
        .inbox-list a { display: block; padding: 0.875rem 1.125rem; color: inherit; text-decoration: none; }
        .inbox-list a:hover, .inbox-list a[aria-current] { background: var(--color-primary-bg); }
        .inbox-list span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.875rem; line-height: 1.5; }
        .inbox .inbox-muted { font-size: 0.8125rem; line-height: 1.5; color: var(--color-text-muted); }
        .inbox-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.9375rem; line-height: 1.6; }
        .inbox-open { padding: 1.25rem; }
        .inbox-open p { margin: 0; overflow-wrap: anywhere; }
        .inbox-entry { margin: 1rem 0 0; padding: 0.875rem 1rem; border-radius: 10px; background: var(--color-bg-light); }
        .inbox-entry[data-kind="out"]  { background: var(--color-primary-bg); }
        .inbox-entry[data-kind="note"] { background: var(--color-accent-bg); }
        .inbox-quote { margin-top: 0.75rem; font-size: 0.8125rem; }
        .inbox-quote summary { width: fit-content; cursor: pointer; font-weight: 600; color: var(--color-primary-text); }
        .inbox-quote .inbox-text { margin-top: 0.5rem; font-size: 0.8125rem; color: var(--color-text-muted); }
        .inbox-files { margin: 0.75rem 0 0; padding: 0; list-style: none; font-size: 0.875rem; line-height: 1.8; overflow-wrap: anywhere; }
        .inbox-files a { color: var(--color-primary-text); font-weight: 600; }
        .inbox-files svg { display: inline; vertical-align: -2px; }
        .inbox-back { display: inline-flex; align-items: center; gap: 0.375rem; margin: 0 0 1rem; font-size: 0.875rem; font-weight: 600; color: var(--color-primary-text); text-decoration: none; }
        .inbox-hint { display: none; padding: 3rem 1.25rem; text-align: center; }
        @media (max-width: 1023px) { .inbox-reading .inbox-side, .inbox-reading .inbox-boxes { display: none; } }
        @media (min-width: 1024px) {
          .inbox-cols { grid-template-columns: 340px minmax(0, 1fr); }
          .inbox-back { display: none; }
          .inbox-hint { display: block; }
        }
      `}</style>

      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.25rem", fontWeight: 800 }}>Εισερχόμενα</h2>
      <p className="inbox-muted" style={{ margin: "0 0 1.25rem" }}>Τα μηνύματα από τη φόρμα επικοινωνίας και τα email στο info@ και το support@trustia.gr. Τα βλέπει όλη η ομάδα, και το καθένα το αναλαμβάνει ένας.</p>

      <nav aria-label="Λίστες μηνυμάτων" className="inbox-boxes">
        {(Object.keys(BOXES) as Box[]).map((b) => (
          <Link key={b} href={href(b)} aria-current={b === box ? "page" : undefined}>{BOXES[b]}{counts[b] ? ` (${counts[b]})` : ""}</Link>
        ))}
      </nav>

      <div className="inbox-cols">
        <div className="inbox-side">
          <div className="inbox-card">
            {rows.length === 0 ? (
              <p className="inbox-muted" style={{ margin: 0, padding: "2.5rem 1.25rem", textAlign: "center" }}>{EMPTY[box]}</p>
            ) : (
              <ul className="inbox-list">
                {rows.map((m) => (
                  <li key={m.id}>
                    <Link href={href(box, page, m.id)} aria-current={open && open !== "gone" && open.id === m.id ? "true" : undefined}>
                      <span style={{ fontWeight: 700 }}>{m.name}</span>
                      <span>{m.subject || m.message}</span>
                      <span className="inbox-muted">
                        {when(m.last_activity_at)}{m.status !== "new" && `, ${STATUS_LABEL[m.status].toLowerCase()}`}{m.assigned_name && `, ${m.assigned_to === me ? "εσύ" : m.assigned_name}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Pager page={page} pages={Math.ceil(total / INBOX_PER_PAGE)} href={(n) => href(box, n)}
            labels={{ previous: "Νεότερα", next: "Παλαιότερα", status: `Σελίδα ${page} από ${Math.ceil(total / INBOX_PER_PAGE)}`, nav: "Σελίδες μηνυμάτων" }} />
        </div>

        <div>
          {open && <Link href={href(box, page)} className="inbox-back"><ArrowLeft size={16} aria-hidden="true" /> Όλα τα μηνύματα</Link>}
          {!open && <p className="inbox-card inbox-muted inbox-hint" style={{ margin: 0 }}>Διάλεξε ένα μήνυμα από τη λίστα.</p>}
          {open === "gone" && <p role="alert" className="inbox-card inbox-open" style={{ margin: 0 }}>Αυτό το μήνυμα δεν υπάρχει πια.</p>}
          {open && open !== "gone" && (
            <article className="inbox-card inbox-open">
              <h3 style={{ margin: "0 0 0.25rem", fontSize: "1.125rem", fontWeight: 800, overflowWrap: "anywhere" }}>{open.subject || "Χωρίς θέμα"}</h3>
              <p className="inbox-muted">
                {STATUS_LABEL[open.status]}{open.assigned_to === me ? ", το έχεις εσύ" : open.assigned_to && `. Το έχει: ${open.assigned_name}`}{open.locale === "en" && ". Έγραψε από την αγγλική έκδοση"}
              </p>

              <div className="inbox-entry">
                <p className="inbox-muted"><b>{open.name}</b>, {open.email}, {when(open.created_at)}</p>
                <FromCustomer text={open.message} mail={open} />
              </div>
              {entries.map((e) => e.kind === "event" ? (
                <p key={e.id} className="inbox-muted" style={{ marginTop: "0.75rem" }}>{e.author_name} {EVENTS[e.body] ?? e.body}, {when(e.created_at)}</p>
              ) : (
                <div key={e.id} className="inbox-entry" data-kind={e.kind}>
                  <p className="inbox-muted"><b>{e.kind === "note" ? "Σημείωση" : e.kind === "out" ? "Απάντηση" : e.author_name ?? open.name}</b>{e.kind !== "in" ? e.author_name && `, ${e.author_name}` : e.sender && `, ${e.sender}`}, {when(e.created_at)}
                    {e.delivery && <>, <span style={{ fontWeight: 600, color: e.delivery === "failed" || e.delivery === "bounced" ? "var(--color-danger)" : undefined }}>{DELIVERY_LABEL[e.delivery]}</span></>}
                  </p>
                  {e.kind === "in" ? <FromCustomer text={e.body} mail={e} /> : <p className="inbox-text">{e.body}</p>}
                  {canReply && canSendAgain(e) && <div style={{ marginTop: "0.75rem" }}><SendAgain entry={e.id} /></div>}
                </div>
              ))}

              {canReply
                ? <InboxActions key={open.id} message={open} mine={open.assigned_to === me} />
                : <p className="inbox-muted" style={{ marginTop: "1.25rem" }}>Η ομάδα σου βλέπει τα μηνύματα, αλλά δεν απαντά.</p>}

              {others.length > 0 && (
                <div style={{ marginTop: "1.5rem", paddingTop: "1rem", borderTop: "1px solid var(--color-border)" }}>
                  <p className="inbox-muted" style={{ fontWeight: 700 }}>Άλλα μηνύματα από το ίδιο email</p>
                  {others.map((o) => (
                    <p key={o.id} style={{ marginTop: "0.375rem", fontSize: "0.875rem" }}>
                      <Link href={href(box, page, o.id)} style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{o.subject || "Χωρίς θέμα"}</Link>{" "}
                      <span className="inbox-muted">{when(o.created_at)}, {STATUS_LABEL[o.status].toLowerCase()}</span>
                    </p>
                  ))}
                </div>
              )}
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
