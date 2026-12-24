// =============================================================
// components/admin/HistoryTab.tsx
// =============================================================
// Admin tab "Ιστορικό" (Global admin only): who changed what and when,
// in sentences. The rows are written by the database (migration 028)
// and nobody can change them from the site.
// =============================================================

import Pager from "@/components/ui/Pager";
import { Link } from "@/i18n/navigation";
import { PERMISSIONS, groupLabel } from "@/lib/access/permissions";
import { TIER_NAME } from "@/lib/categories";
import { STORED_PLANS, type StoredPlan } from "@/lib/constants";
import { formatter } from "@/lib/format";
import { REVIEW_REASONS, type ReviewReason } from "@/lib/review-reasons";
import { STOP_REASONS, isStopReason } from "@/lib/stop-reasons";
import { DEAL_ACTIONS, greekDay } from "@/lib/member-deals";

type Values = Record<string, unknown>;
export interface HistoryRow {
  id:           string;
  created_at:   string;
  action:       string;
  /** Email, or null when the system did it */
  actor:        string | null;
  actor_groups: string | null;
  details:      { label?: string; before?: Values; after?: Values } | null;
  total:        number;
}

export const HISTORY_AREAS: Record<string, string> = {
  staff: "Προσωπικό", professional: "Επαγγελματίες", licence: "Άδειες", payment: "Πληρωμές", report: "Αναφορές", review: "Κριτικές",
  category: "Κατηγορίες", announcement: "Ανακοινώσεις", setting: "Ρυθμίσεις", price: "Τιμές", deal: "Συμφωνίες",
};
export const HISTORY_PER_PAGE = 50;

const ACTIONS: Record<string, string> = {
  "group.insert": "Νέα ομάδα", "group.update": "Αλλαγή ομάδας", "group.delete": "Διαγραφή ομάδας",
  "member.insert": "Μπήκε σε ομάδα", "member.accept": "Δέχτηκε την πρόσκληση", "member.delete": "Βγήκε από ομάδα",
  "invitation.insert": "Πρόσκληση", "invitation.delete": "Ακύρωση πρόσκλησης",
  "professional.update": "Κατάσταση επαγγελματία", "professional.trades": "Επαγγέλματα", "professional.category": "Κύριο επάγγελμα", "professional.stop": "Αιτία για το κρυμμένο προφίλ", "professional.objection": "Απάντηση σε ένσταση", "professional.details": "Αλλαγή στοιχείων", "licence.update": "Άδεια", "payment.update": "Πληρωμή", "report.update": "Αναφορά για",
  "review.take_down": "Κατέβηκε κριτική για", "review.restore": "Ξαναμπήκε κριτική για",
  "category.insert": "Νέα κατηγορία", "category.update": "Αλλαγή κατηγορίας", "category.delete": "Διαγραφή κατηγορίας",
  "announcement.insert": "Νέα ανακοίνωση", "announcement.update": "Αλλαγή ανακοίνωσης", "announcement.delete": "Διαγραφή ανακοίνωσης",
  "setting.insert": "Νέα ρύθμιση", "setting.update": "Αλλαγή ρύθμισης", "setting.delete": "Διαγραφή ρύθμισης",
  "price.insert": "Νέα τιμή", "price.update": "Αλλαγή τιμής", "price.delete": "Διαγραφή τιμής",
  ...DEAL_ACTIONS,
};
const FIELDS: Record<string, string> = {
  trades: "Επαγγέλματα", category_id: "Επάγγελμα", name: "Όνομα", group: "Ομάδα", grants: "Δικαιώματα", status: "Κατάσταση", payment_status: "Πληρωμή", licence: "Κατάσταση", note: "Γιατί", review_reason: "Λόγος", stop_reason: "Αιτία", new_name: "Νέο όνομα", accepted: "Έγινε δεκτό", rating: "Αστέρια",
  name_el: "Ελληνικό όνομα", name_en: "Αγγλικό όνομα", tier: "Ομάδα τιμής", icon: "Εικονίδιο", active: "Φαίνεται στο site",
  text_el: "Ελληνικό κείμενο", text_en: "Αγγλικό κείμενο", link_url: "Σύνδεσμος", value: "Τιμή", total: "Ποσό", months: "Μήνες",
  deal: "Συμφωνία", until: "Έως", late_days: "Μέρες καθυστέρησης", late_since: "Έληξε",
};
const LICENCE_WORDS: Record<string, string> = { declared: "δηλώθηκε", verified: "ελέγχθηκε", refused: "δεν επιβεβαιώθηκε" };
const WORDS: Record<string, string> = {
  active: "ενεργός", inactive: "ανενεργός", banned: "αποκλεισμένος", pending: "εκκρεμεί", verified: "πληρώθηκε", failed: "απέτυχε",
  refunded: "επιστράφηκε", reviewed: "ελέγχθηκε", resolved: "επιλύθηκε", dismissed: "απορρίφθηκε", true: "ναι", false: "όχι",
};

/** "pros.view:tier:light" in words */
function grantText(grant: string, categoryNames: Record<string, string>): string {
  const [permission, scope, id] = grant.split(":");
  const label = PERMISSIONS.find((p) => p.id === permission)?.label ?? permission;
  return scope === "all" ? label : `${label} (${TIER_NAME[id as keyof typeof TIER_NAME] ?? categoryNames[id] ?? id})`;
}

function show(field: string, value: unknown, categoryNames: Record<string, string>): string {
  if (value === undefined || value === null || value === "") return "τίποτα";
  if (Array.isArray(value)) return value.length ? value.map((v) => (field === "grants" ? grantText(String(v), categoryNames) : field === "trades" ? categoryNames[String(v)] ?? String(v) : String(v))).join(", ") : "κανένα";
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${v}`).join(", ");
  if (field === "category_id") return categoryNames[String(value)] ?? String(value);
  if (field === "group" || field === "name") return groupLabel(String(value));
  if (field === "review_reason") return REVIEW_REASONS[value as ReviewReason]?.staff ?? String(value);
  if (field === "stop_reason" && isStopReason(value)) return STOP_REASONS[value].staff;
  if (field === "licence") return LICENCE_WORDS[String(value)] ?? String(value);
  if (field === "tier") return TIER_NAME[value as keyof typeof TIER_NAME] ?? String(value);
  if (["status", "payment_status", "active", "accepted"].includes(field)) return WORDS[String(value)] ?? String(value);
  if (field === "deal")  return value === "free" ? "Δωρεάν" : `Έκπτωση ${value}`;
  if (field === "until") return value === "none" ? "χωρίς τέλος" : String(value);
  if (field === "late_since") return greekDay(String(value));
  if (field === "total") return formatter(false).price(Number(value));
  return String(value);
}

/** Prices are stored as "trades annual" */
function labelText(row: HistoryRow): string | undefined {
  const label = row.details?.label;
  if (!label || !row.action.startsWith("price.")) return label;
  const [tier, plan] = label.split(" ");
  return `${TIER_NAME[tier as keyof typeof TIER_NAME] ?? tier}, ${STORED_PLANS[plan as StoredPlan] ?? plan} μήνες`;
}

export default function HistoryTab({ rows, area, page, categoryNames }: { rows: HistoryRow[]; area: string | null; page: number; categoryNames: Record<string, string> }) {
  const pages = Math.ceil((rows[0]?.total ?? 0) / HISTORY_PER_PAGE);
  const href  = (a: string | null, n = 1) => `/admin?tab=history${a ? `&area=${a}` : ""}${n > 1 ? `&page=${n}` : ""}`;

  return (
    <div>
      <style>{`
        .history-areas { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0 0 1.25rem; }
        .history-areas a { padding: 0.375rem 0.875rem; border: 1.5px solid var(--color-border); border-radius: 99px; background: var(--color-bg-elevated); color: var(--color-text); font-size: 0.8125rem; font-weight: 600; text-decoration: none; }
        .history-areas a[aria-current] { background: var(--color-primary-fill); border-color: var(--color-primary); color: #fff; }
        .history-list { margin: 0; padding: 0; list-style: none; background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; }
        .history-list li { padding: 0.875rem 1.25rem; font-size: 0.875rem; line-height: 1.5; overflow-wrap: anywhere; }
        .history-list li + li { border-top: 1px solid var(--color-border); }
        .history-list p { margin: 0; }
        .history-muted { font-size: 0.8125rem; color: var(--color-text-muted); }
      `}</style>
      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.25rem", fontWeight: 800 }}>Ιστορικό</h2>
      <p style={{ margin: "0 0 1.25rem", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>Ποιος άλλαξε τι και πότε. Δεν διορθώνεται και δεν διαγράφεται από το admin.</p>

      <nav aria-label="Φίλτρο ιστορικού" className="history-areas">
        <Link href={href(null)} aria-current={area === null ? "page" : undefined}>Όλα</Link>
        {Object.entries(HISTORY_AREAS).map(([id, label]) => <Link key={id} href={href(id)} aria-current={area === id ? "page" : undefined}>{label}</Link>)}
      </nav>

      {rows.length === 0 ? (
        <p style={{ margin: 0, padding: "2.5rem 1.25rem", textAlign: "center", background: "var(--color-bg-elevated)", border: "1px solid var(--color-border)", borderRadius: "12px", color: "var(--color-text-muted)" }}>
          Δεν υπάρχει καμία αλλαγή ακόμα.
        </p>
      ) : (
        <ul className="history-list">
          {rows.map((r) => {
            const before = r.details?.before, after = r.details?.after;
            const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
              // Saving a group stores its name and rights both times; only the difference is news
              .filter((f) => JSON.stringify(before?.[f]) !== JSON.stringify(after?.[f]));
            return (
              <li key={r.id}>
                <p><b>{ACTIONS[r.action] ?? r.action}{r.details?.label && ":"}</b> {labelText(r)}</p>
                {fields.map((f) => (
                  <p key={f}>
                    {FIELDS[f] ?? f}: {before && after ? <>{show(f, before[f], categoryNames)} <span aria-label="έγινε">→</span> {show(f, after[f], categoryNames)}</> : show(f, (after ?? before)?.[f], categoryNames)}
                  </p>
                ))}
                <p className="history-muted">
                  {r.actor ?? "Σύστημα"}{r.actor_groups && ` (${r.actor_groups.split(", ").map(groupLabel).join(", ")})`}, {formatter(false).moment(r.created_at)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} pages={pages} href={(n) => href(area, n)}
        labels={{ previous: "Νεότερα", next: "Παλαιότερα", status: `Σελίδα ${page} από ${pages}`, nav: "Σελίδες ιστορικού" }} />
    </div>
  );
}
