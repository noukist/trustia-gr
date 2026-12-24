// =============================================================
// components/admin/StatsTab.tsx
// =============================================================
// Admin tab "Στατιστικά": the questions an owner asks. The database
// counts (owner_statistics, migration 100) and gives only totals: no
// person is followed, so nothing here can say what one visitor did.
//
// Server Component. The choices live in the URL, so a view can be shared.
// =============================================================

import type { CSSProperties, ReactNode } from "react";
import { formatter } from "@/lib/format";
import { Link } from "@/i18n/navigation";

interface Steps {
  searches: number; empty: number; views: number; phones: number;
  requests: number; accepted: number; declined: number; expired: number; waiting: number; taken_back: number; completed: number;
  /** Half of the answers came faster than this. null: no answers */
  median_minutes: number | null;
}
export interface Statistics {
  days: number;
  /** The first day with a count of searches. null: none yet */
  counting_since: string | null;
  now: Steps;
  before: Steps;
  missing: { category_id: string; city: string; searches: number; empty: number }[];
  wanted: { category_id: string; searches: number }[];
  members: {
    customers: number; customers_google: number; customers_before: number;
    professionals: number; professionals_invited: number; professionals_before: number;
  };
}

/** What the page can be asked for. Anything else in the URL is ignored. */
export const STATS_DAYS = [7, 30, 90, 365];
export interface StatsChoice { days: number; demo: boolean }
export function statsChoice(sp: Record<string, string | string[] | undefined>): StatsChoice {
  return { days: STATS_DAYS.includes(Number(sp.days)) ? Number(sp.days) : 30, demo: sp.demo === "1" };
}

/** With fewer than this, one person more or less changes the percentage too much to say it */
const ENOUGH = 20;

const nf = new Intl.NumberFormat("el-GR");
const percent = (part: number, whole: number) => (whole >= ENOUGH ? `${Math.round((100 * part) / whole)}%` : null);
const CITY: Record<string, string> = { "": "όλη η Ελλάδα", other: "άλλη περιοχή" };

function duration(minutes: number): string {
  if (minutes < 60) return minutes === 1 ? "1 λεπτό" : `${minutes} λεπτά`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours === 1 ? "1 ώρα" : `${hours} ώρες`;
  return `${Math.round(hours / 24)} μέρες`;
}

/** "12 πριν": the same number of days before. No arrows and no colours: more is not always better */
const before = (n: number) => <span className="stat-muted" style={{ whiteSpace: "nowrap" }}>πριν: {nf.format(n)}</span>;

const CARD: CSSProperties = { background: "var(--color-bg-elevated)", border: "1px solid var(--color-border)", borderRadius: "12px" };

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} style={{ marginBottom: "2rem" }}>
      <h3 id={id} style={{ margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 700 }}>{title}</h3>
      {note && <p className="stat-muted" style={{ margin: "0 0 0.75rem", lineHeight: 1.55 }}>{note}</p>}
      {children}
    </section>
  );
}

export default function StatsTab({ data, choice, categoryNames, coverage }: {
  data: Statistics | null; choice: StatsChoice; categoryNames: Record<string, string>;
  /** The person may open the page "Κάλυψη" */
  coverage: boolean;
}) {
  const href = (change: Partial<StatsChoice>) => {
    const c = { ...choice, ...change };
    return `/admin?tab=stats${c.days !== 30 ? `&days=${c.days}` : ""}${c.demo ? "&demo=1" : ""}`;
  };
  const pick = (label: string, options: { text: string; on: boolean; change: Partial<StatsChoice> }[]) => (
    <nav aria-label={label} className="stat-pick">
      <span>{label}</span>
      {options.map((o) => <Link key={o.text} href={href(o.change)} scroll={false} aria-current={o.on ? "true" : undefined}>{o.text}</Link>)}
    </nav>
  );
  const heading = (
    <>
      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.25rem", fontWeight: 800 }}>Στατιστικά</h2>
      <p style={{ margin: "0 0 1.25rem", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
        Πόσοι ψάχνουν, πόσοι κλείνουν και πού σταματάνε. Μόνο σύνολα: δεν παρακολουθούμε κανέναν επισκέπτη.
      </p>
    </>
  );
  if (!data) return <div>{heading}<p role="alert">Δεν διαβάστηκαν τα στατιστικά. Άνοιξε ξανά τη σελίδα.</p></div>;

  const { now, before: old, members } = data;
  const name = (id: string) => (id === "" ? "Χωρίς υπηρεσία" : categoryNames[id] ?? id);

  // Each step beside the one before it. Totals, not the same people
  const steps = [
    { label: "Αναζητήσεις",           n: now.searches,  was: old.searches,  of: null },
    { label: "Άνοιξαν προφίλ",        n: now.views,     was: old.views,     of: null },
    { label: "Είδαν τηλέφωνο",        n: now.phones,    was: old.phones,    of: { n: now.views, text: "των προφίλ που άνοιξαν" } },
    { label: "Έστειλαν αίτημα",       n: now.requests,  was: old.requests,  of: { n: now.views, text: "των προφίλ που άνοιξαν" } },
    { label: "Ο επαγγελματίας δέχτηκε", n: now.accepted, was: old.accepted, of: { n: now.requests, text: "των αιτημάτων" } },
    { label: "Η δουλειά έγινε",       n: now.completed, was: old.completed, of: { n: now.accepted, text: "όσων δέχτηκε" } },
  ];
  const most     = Math.max(1, ...steps.map((s) => s.n));
  const replied  = now.accepted + now.declined;
  const due      = replied + now.expired; // those still waiting or taken back say nothing about the professional
  const nothing  = steps.every((s) => s.n === 0) && members.customers + members.professionals === 0;
  const since    = data.counting_since ? formatter(false).short(data.counting_since) : null;

  return (
    <div>
      <style>{`
        .stat-muted { color: var(--color-text-muted); font-size: 0.875rem; }
        .stat-pick { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0 0 0.75rem; font-size: 0.875rem; }
        .stat-pick span { min-width: 8rem; color: var(--color-text-muted); }
        .stat-pick a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 0.875rem; border: 1.5px solid var(--color-border); border-radius: 99px; background: var(--color-bg-elevated); color: var(--color-text); font-weight: 600; text-decoration: none; }
        .stat-pick a[aria-current] { background: var(--color-primary-fill, var(--color-primary-dark)); border-color: var(--color-primary-fill, var(--color-primary-dark)); color: #fff; }
        .stat-steps { list-style: none; margin: 0; padding: 0.5rem 1.25rem; }
        .stat-steps li { display: grid; grid-template-columns: 13rem minmax(0, 1fr) 15rem; gap: 0.25rem 1rem; align-items: center; padding: 0.625rem 0; }
        .stat-steps li + li, .stat-rows li + li { border-top: 1px solid var(--color-border); }
        .stat-bar { display: flex; align-items: center; gap: 0.625rem; font-weight: 700; font-variant-numeric: tabular-nums; }
        .stat-bar i { display: block; height: 16px; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--color-primary); }
        .stat-rows { list-style: none; margin: 0; padding: 0; }
        .stat-rows li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.75rem 1.25rem; font-size: 0.9375rem; line-height: 1.5; }
        .stat-rows li > :last-child { text-align: right; flex-shrink: 0; font-variant-numeric: tabular-nums; }
        .stat-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 0 1.5rem; }
        @media (max-width: 760px) { .stat-pick span { min-width: 100%; } .stat-steps li { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
      {heading}

      {pick("Διάστημα", STATS_DAYS.map((days) => ({ text: days === 365 ? "1 χρόνος" : `${days} μέρες`, on: choice.days === days, change: { days } })))}
      {pick("Ποια μετράνε", [
        { text: "Μόνο πραγματικά", on: !choice.demo, change: { demo: false } },
        { text: "Και τα φανταστικά προφίλ", on: choice.demo, change: { demo: true } },
      ])}

      <p style={{ margin: "1.25rem 0 1.5rem", padding: "0.875rem 1.125rem", borderRadius: "10px", backgroundColor: "var(--color-accent-bg)", fontSize: "0.9375rem", lineHeight: 1.6 }}>
        {nothing
          ? "Δεν υπάρχουν ακόμα αριθμοί για αυτό το διάστημα."
          : now.requests < ENOUGH
          ? `Οι αριθμοί είναι ακόμα λίγοι για συμπεράσματα. Ποσοστό εμφανίζεται από ${ENOUGH} και πάνω.`
          : "Κάθε βήμα είναι σύνολο, όχι οι ίδιοι άνθρωποι."}
        {choice.demo && " Μετράνε και τα φανταστικά προφίλ: η εικόνα είναι παράδειγμα, όχι η αλήθεια."}
        {since ? ` Αναζητήσεις, προφίλ και τηλέφωνα μετράνε ανά ημέρα από ${since}.` : " Αναζητήσεις, προφίλ και τηλέφωνα δεν έχουν αρχίσει ακόμα να μετράνε."}
      </p>

      <Section id="stat-steps" title="Από την αναζήτηση στη δουλειά" note={`Τελευταίες ${data.days} μέρες. «Πριν» είναι οι ${data.days} μέρες που προηγήθηκαν.`}>
        <ol className="stat-steps" style={CARD}>
          {steps.map((s) => {
            const share = s.of && percent(s.n, s.of.n);
            return (
              <li key={s.label}>
                <span>{s.label}</span>
                <span className="stat-bar"><i aria-hidden style={{ width: `${(85 * s.n) / most}%` }} />{nf.format(s.n)}</span>
                <span className="stat-muted">{share && `${share} ${s.of!.text}, `}{before(s.was)}</span>
              </li>
            );
          })}
        </ol>
      </Section>

      <div className="stat-two">
        <Section id="stat-missing" title="Έψαξαν και δεν βρήκαν" note={choice.demo ? "Κανένα αποτέλεσμα." : "Κανένας πραγματικός επαγγελματίας στα αποτελέσματα."}>
          {data.missing.length === 0 ? <p style={{ ...CARD, margin: 0, padding: "1.25rem" }}>Τίποτα σε αυτό το διάστημα.</p> : (
            <ol className="stat-rows" style={CARD}>
              {data.missing.map((m) => (
                <li key={`${m.category_id} ${m.city}`}>
                  <span><b>{name(m.category_id)}</b>, {CITY[m.city] ?? m.city}</span>
                  <span>{m.empty === m.searches ? nf.format(m.empty) : `${nf.format(m.empty)} από ${nf.format(m.searches)}`}</span>
                </li>
              ))}
            </ol>
          )}
          {coverage && <p style={{ margin: "0.5rem 0 0" }}><Link href="/admin?tab=coverage" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 600, color: "var(--color-primary-text, var(--color-primary-dark))" }}>Πού λείπουν επαγγελματίες, πόλη με πόλη</Link></p>}
        </Section>

        <Section id="stat-wanted" title="Τι ψάχνουν περισσότερο" note="Αναζητήσεις ανά υπηρεσία. Κατά προσέγγιση: όποιος ψάχνει πολλές φορές, μετράει πολλές.">
          {data.wanted.length === 0 ? <p style={{ ...CARD, margin: 0, padding: "1.25rem" }}>Τίποτα σε αυτό το διάστημα.</p> : (
            <ol className="stat-rows" style={CARD}>
              {data.wanted.map((w) => <li key={w.category_id}><b>{name(w.category_id)}</b><span>{nf.format(w.searches)}</span></li>)}
            </ol>
          )}
        </Section>

        <Section id="stat-replies" title="Πόσο γρήγορα απαντούν" note="Μόνο τα αιτήματα μέσα από το site, όχι τα τηλεφωνήματα.">
          <ul className="stat-rows" style={CARD}>
            <li><span>Συνήθης χρόνος απάντησης<br /><span className="stat-muted">Οι μισές απαντήσεις ήρθαν πιο γρήγορα</span></span>
              <span><b>{now.median_minutes === null ? "Καμία απάντηση" : duration(now.median_minutes)}</b><br />{old.median_minutes !== null && <span className="stat-muted">πριν: {duration(old.median_minutes)}</span>}</span></li>
            <li><span>Απάντησαν</span><b>{nf.format(replied)} από {nf.format(due)}{percent(replied, due) && ` (${percent(replied, due)})`}</b></li>
            <li><span>Αρνήθηκαν</span><span>{nf.format(now.declined)}</span></li>
            <li><span>Έληξαν χωρίς απάντηση</span><span>{nf.format(now.expired)}</span></li>
            <li><span>Περιμένουν ακόμα</span><span>{nf.format(now.waiting)}</span></li>
            <li><span>Τα πήρε πίσω ο πελάτης πριν την απάντηση</span><span>{nf.format(now.taken_back)}</span></li>
          </ul>
        </Section>

        <Section id="stat-members" title="Νέα μέλη" note="Από πού ήρθε κάποιος το ξέρουμε μόνο όταν τον κάλεσε επαγγελματίας με τον σύνδεσμό του.">
          <ul className="stat-rows" style={CARD}>
            <li><span>Επαγγελματίες<br /><span className="stat-muted">{nf.format(members.professionals_invited)} με πρόσκληση</span></span><span><b>{nf.format(members.professionals)}</b><br />{before(members.professionals_before)}</span></li>
            <li><span>Πελάτες<br /><span className="stat-muted">{nf.format(members.customers_google)} με λογαριασμό Google</span></span><span><b>{nf.format(members.customers)}</b><br />{before(members.customers_before)}</span></li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
