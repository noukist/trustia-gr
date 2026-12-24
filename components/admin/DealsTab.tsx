// =============================================================
// components/admin/DealsTab.tsx
// =============================================================
// Admin tab "Συμφωνίες": personal deals and members who renewed late.
//
// The usual cases follow the rules of docs/member-prices.md. Here a
// person decides about the rest, so the page puts first what helps to
// decide: what somebody did for Trustia, and how late they are.
// =============================================================

import { ChevronLeft, Search } from "lucide-react";
import Button from "@/components/ui/Button";
import DealForm, { LateDecision, UndoKeep } from "@/components/admin/DealForm";
import { Link } from "@/i18n/navigation";
import { findCategory, type SiteCategory } from "@/lib/categories";
import { DEAL_ACTIONS, dealName, greekDay, type DealsHome, type FoundMember, type MemberCard } from "@/lib/member-deals";
import { euros } from "@/lib/pricing";

const days = (n: number) => (n === 1 ? "1 μέρα" : `${n} μέρες`);
const people = (n: number) => (n === 1 ? "1 επαγγελματία" : `${n} επαγγελματίες`);
const href = (id: string) => `/admin?tab=deals&pro=${id}`;

const CSS = `
  .deals h2 { margin: 0 0 0.25rem; font-size: 1.25rem; font-weight: 800; }
  .deals h3 { margin: 0 0 0.75rem; font-size: 1rem; font-weight: 700; }
  .deals-muted { margin: 0.5rem 0 0; font-size: 0.875rem; line-height: 1.5; color: var(--color-text-muted); }
  .deals-box { background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; padding: 1.25rem; margin: 0 0 1.25rem; }
  .deals-box.waits { border: 2px solid var(--color-accent); }
  .deals-search { display: flex; gap: 0.5rem; }
  .deals-search input { flex: 1; min-width: 0; }
  .deals-list { margin: 0; padding: 0; list-style: none; }
  .deals-list li + li { border-top: 1px solid var(--color-border); }
  .deals-list a { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.125rem 1rem; padding: 0.75rem 0; color: var(--color-text); text-decoration: none; }
  .deals-list a:hover b { text-decoration: underline; }
  .deals-list span { font-size: 0.875rem; color: var(--color-text-muted); }
  .deals-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin: 0 0 1.25rem; }
  .deals-facts dt { font-size: 0.8125rem; color: var(--color-text-muted); }
  .deals-facts dd { margin: 0; font-size: 1.25rem; font-weight: 800; }
  .deals-facts dd small { display: block; font-size: 0.8125rem; font-weight: 400; color: var(--color-text-muted); }
  .deals-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
  .deals-chips button { min-height: 40px; padding: 0.375rem 0.875rem; border: 1.5px solid var(--color-border); border-radius: 99px; background: var(--color-bg-elevated); color: var(--color-text); font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
  .deals-chips button[aria-pressed="true"] { border-color: var(--color-primary); background: var(--color-primary-bg); color: var(--color-primary-dark); }
  .deals-chips button:focus-visible { outline: 3px solid var(--color-primary); outline-offset: 2px; }
  .deals-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
  .deals-preview { margin: 1rem 0 0; padding: 0.875rem 1rem; border-radius: 10px; background: var(--color-primary-bg); font-size: 0.9375rem; line-height: 1.5; }
  .deals-preview small { display: block; color: var(--color-text-muted); }
  .deals-error { margin: 0.75rem 0 0; font-size: 0.875rem; font-weight: 600; color: var(--color-danger); }
  .deals-log { margin: 0; padding: 0; list-style: none; font-size: 0.875rem; line-height: 1.5; }
  .deals-log li { padding: 0.625rem 0; overflow-wrap: anywhere; }
  .deals-log li + li { border-top: 1px solid var(--color-border); }
`;

export default function DealsTab({ home, member, asked, query, found, canGive, categories, now }: {
  home:    DealsHome;
  member:  MemberCard | null;
  /** An address with ?pro= whose member was not found */
  asked:   boolean;
  query:   string;
  found:   FoundMember[];
  /** May give deals, not only forgive a small delay */
  canGive: boolean;
  categories: SiteCategory[];
  now:     number;
}) {
  return (
    <div className="deals">
      <style>{CSS}</style>
      {member ? <Member m={member} home={home} canGive={canGive} categories={categories} now={now} /> : (
        <>
          <div style={{ marginBottom: "1.25rem" }}>
            <h2>Συμφωνίες</h2>
            <p className="deals-muted">Δωρεάν θέση ή έκπτωση για όσους αξίζουν κάτι παραπάνω. Δεν αλλάζει τη σειρά στην αναζήτηση ούτε τις κριτικές.</p>
          </div>
          {asked && <p role="alert" className="deals-box">Αυτό το προφίλ δεν βρέθηκε.</p>}

          {home.waiting.length > 0 && (
            <section className="deals-box waits">
              <h3>Περιμένουν την απόφασή σου</h3>
              <ul className="deals-list">
                {home.waiting.map((w) => (
                  <li key={w.id}><Link href={href(w.id)}>
                    <b>{w.name}</b>
                    <span>{[`${days(w.lateDays)} καθυστέρηση`, w.asked && "ζήτησε να κρατήσει την τιμή", w.brought > 0 && `έφερε ${people(w.brought)}`].filter(Boolean).join(", ")}</span>
                  </Link></li>
                ))}
              </ul>
            </section>
          )}

          <section className="deals-box">
            <h3><label htmlFor="deals-q">Βρες επαγγελματία</label></h3>
            <form className="deals-search" role="search">
              <input type="hidden" name="tab" value="deals" />
              <input id="deals-q" name="q" defaultValue={query} className="ui-field-input" placeholder="Όνομα ή επώνυμο" autoComplete="off" maxLength={60} />
              <Button type="submit"><Search size={16} aria-hidden="true" />Βρες</Button>
            </form>
            {query && (found.length
              ? <ul className="deals-list" style={{ marginTop: "0.5rem" }}>
                  {found.map((f) => (
                    <li key={f.id}><Link href={href(f.id)}>
                      <b>{f.name}</b>
                      <span>{[findCategory(categories, f.category_id)?.nameEl ?? f.category_id, f.city, f.made_up && "φανταστικό προφίλ"].filter(Boolean).join(", ")}</span>
                    </Link></li>
                  ))}
                </ul>
              : <p className="deals-muted" role="status">Δεν βρέθηκε κανείς με αυτό το όνομα.</p>)}
          </section>

          <section className="deals-box">
            <h3>Ποιοι έχουν συμφωνία</h3>
            {home.deals.length === 0 ? <p className="deals-muted">Κανείς ακόμα.</p> : (
              <ul className="deals-list">
                {home.deals.map((d) => (
                  <li key={d.id}><Link href={href(d.id)}><b>{d.name}</b><span>{dealName(d.percent)}, {d.over ? "έληξε" : d.until ? `έως ${greekDay(d.until)}` : "χωρίς τέλος"}</span></Link></li>
                ))}
              </ul>
            )}
          </section>

          <section className="deals-box">
            <h3>Σταθερή τιμή: {home.taken} από τις {home.places} θέσεις</h3>
            <p className="deals-muted" style={{ marginTop: 0 }}>
              Οι πρώτοι {home.places} που πληρώνουν κρατούν την τιμή τους όσο ανανεώνουν. Γίνεται μόνο του, δεν χρειάζεται να πατήσεις κάτι.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function Member({ m, home, canGive, categories, now }: { m: MemberCard; home: DealsHome; canGive: boolean; categories: SiteCategory[]; now: number }) {
  const late   = m.late;
  const waits  = late?.paused && !late.decision;
  const ended  = m.coveredUntil && Date.parse(m.coveredUntil) < now;
  const { brought, paid } = m;

  return (
    <>
      <p style={{ margin: "0 0 1rem" }}>
        <Link href="/admin?tab=deals" style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-primary)" }}><ChevronLeft size={16} aria-hidden="true" />Όλες οι συμφωνίες</Link>
      </p>
      <div style={{ marginBottom: "1.25rem" }}>
        <h2>{m.name}</h2>
        <p className="deals-muted" style={{ marginTop: 0 }}>
          {[findCategory(categories, m.categoryId)?.nameEl ?? m.categoryId, m.city, m.madeUp && "φανταστικό προφίλ"].filter(Boolean).join(", ")}
          {m.slug && <>. <a href={`/professional/${m.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary)" }}>Δες το προφίλ</a></>}
        </p>
      </div>

      {/* What they did for Trustia */}
      <dl className="deals-facts deals-box">
        <div><dt>Έφερε στο Trustia</dt><dd>{brought.people}
          <small>{brought.people > 0 ? `${brought.active} με ενεργό προφίλ, ${brought.paying} έχουν πληρώσει` : "κανέναν με τον σύνδεσμό του προφίλ"}</small></dd></div>
        <div><dt>Έχει πληρώσει</dt><dd>{euros(paid.total)}<small>{paid.times === 1 ? "1 φορά" : `${paid.times} φορές`}</small></dd></div>
        <div><dt>Μέλος από</dt><dd style={{ fontSize: "1rem", lineHeight: "1.875rem" }}>{greekDay(m.joined)}
          <small>{m.reviews > 0 ? `${m.reviews} ${m.reviews === 1 ? "κριτική" : "κριτικές"}, ${m.rating.toFixed(1)} στα 5` : "χωρίς κριτικές"}</small></dd></div>
        <div><dt>{ended ? "Έληξε" : "Καλύπτεται έως"}</dt><dd style={{ fontSize: "1rem", lineHeight: "1.875rem" }}>{m.noEnd ? "χωρίς τέλος" : m.coveredUntil ? greekDay(m.coveredUntil) : "χωρίς συνδρομή"}
          {m.price && <small>{m.price.own === 0 ? "δεν πληρώνει" : m.price.own === m.price.list ? `ετήσιο ${euros(m.price.list)}` : `ετήσιο ${euros(m.price.own)} αντί για ${euros(m.price.list)}`}</small>}</dd></div>
      </dl>

      {m.own ? <p className="deals-box" role="note">Είναι το δικό σου προφίλ. Για συμφωνίες και καθυστερήσεις αποφασίζει κάποιος άλλος.</p> : (
        <>
          {late?.paused && (
            <section className={`deals-box${waits ? " waits" : ""}`}>
              <h3>{waits ? `Δεν ανανέωσε εγκαίρως: ${days(late.days)}` : "Η παλιά τιμή δεν κρατήθηκε"}</h3>
              <p className="deals-muted" style={{ margin: "0 0 1rem" }}>
                {waits
                  ? `Έληξε στις ${greekDay(late.since)}. Η τιμή του προφίλ είναι σε παύση, δεν χάθηκε. Αν την κρατήσεις, έχει 30 μέρες να ανανεώσει και φαίνεται ξανά στην αναζήτηση.`
                  : "Πληρώνει τη σημερινή τιμή. Αν άλλαξες γνώμη, δώσ' την πίσω όποτε θέλεις."}
              </p>
              <LateDecision id={m.id} decided={!waits} askedAt={late.askedAt} canDecide={canGive || late.days <= home.helperDays} limit={home.helperDays} />
            </section>
          )}
          {late?.canUndo && late.keepUntil && (
            <section className="deals-box">
              <h3>Κρατάει την τιμή του προφίλ</h3>
              <p className="deals-muted" style={{ margin: "0 0 1rem" }}>Έχει έως {greekDay(late.keepUntil)} να ανανεώσει.</p>
              {(canGive || late.days <= home.helperDays) && <UndoKeep id={m.id} />}
            </section>
          )}
          {m.locked && !late?.paused && (
            <p className="deals-box">Κρατάει σταθερή τιμή: είναι στους πρώτους {home.places} που πλήρωσαν, από {greekDay(m.locked)}.</p>
          )}

          {(canGive || m.deal) && (
            <section className="deals-box">
              <h3>{m.deal ? `Έχει: ${dealName(m.deal.percent)}, ${m.deal.over ? "έληξε" : m.deal.until ? `έως ${greekDay(m.deal.until)}` : "χωρίς τέλος"}` : "Δώσε συμφωνία"}</h3>
              {m.deal && <p className="deals-muted" style={{ margin: "0 0 1rem" }}>Γιατί: {m.deal.reason}</p>}
              {canGive && <DealForm key={m.deal?.id ?? "new"} member={{ id: m.id, deal: m.deal, subscriptionUntil: m.subscriptionUntil }} now={now} />}
            </section>
          )}
        </>
      )}

      {m.log.length > 0 && (
        <section className="deals-box">
          <h3>Ποιος αποφάσισε τι</h3>
          <ul className="deals-log">
            {m.log.map((l) => {
              const after = l.details?.after ?? {};
              const deal  = after.deal ? `${after.deal === "free" ? "Δωρεάν" : `Έκπτωση ${after.deal}`}, ${after.until === "none" ? "χωρίς τέλος" : `έως ${after.until}`}` : "";
              return (
                <li key={l.at + l.action}>
                  <b>{DEAL_ACTIONS[l.action] ?? l.action}</b>{deal && `: ${deal}`}{after.note ? `. ${after.note}` : ""}
                  <br /><span style={{ color: "var(--color-text-muted)" }}>{l.actor ?? "Σύστημα"}, {new Date(l.at).toLocaleString("el-GR", { timeZone: "Europe/Athens", dateStyle: "short", timeStyle: "short" })}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
