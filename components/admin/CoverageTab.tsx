// =============================================================
// components/admin/CoverageTab.tsx
// =============================================================
// Admin tab "Κάλυψη": in which big cities which services are missing,
// and where to start. The database counts and puts them in order
// (coverage_gaps, migration 065). No AI model: the same question always
// gets the same answer, at no cost.
//
// Server Component. The choices live in the URL, so a view can be shared.
// =============================================================

import type { CSSProperties } from "react";
import { formatter } from "@/lib/format";
import { Link } from "@/i18n/navigation";

export interface Coverage {
  goal: number;
  km: number;
  /** Services open on the site */
  services: number;
  real: number;
  demo: number;
  /** Requests for places outside our list of cities */
  elsewhere: number;
  cities: {
    id: string; name_el: string; people_k: number;
    /** Services that reached the goal, that have someone but not enough, and with nobody */
    covered: number; some: number; none: number;
    first_need_missing: number; asked: number;
  }[];
  gaps: { city: string; category: string; first_need: boolean; have: number; asked: number }[];
}

/** What the page can be asked for. Anything else in the URL is ignored. */
export const COVERAGE_GOALS = [1, 3, 5];
export const COVERAGE_KM    = [10, 25, 60];
export const COVERAGE_ROWS  = 15;
export interface CoverageChoice { goal: number; km: number; demo: boolean; city: string | null }

export function coverageChoice(sp: Record<string, string | string[] | undefined>): CoverageChoice {
  const oneOf = (value: unknown, allowed: number[], usual: number) => (allowed.includes(Number(value)) ? Number(value) : usual);
  return {
    goal: oneOf(sp.goal, COVERAGE_GOALS, 3),
    km:   oneOf(sp.km, COVERAGE_KM, 25),
    demo: sp.demo === "1",
    city: typeof sp.city === "string" && /^[a-z]{2,20}$/.test(sp.city) ? sp.city : null,
  };
}

const people = (k: number) => (k >= 1000 ? `${formatter(false).rating(k / 1000)} εκατ.` : `${k} χιλ.`);

const CARD: CSSProperties = { background: "var(--color-bg-elevated)", border: "1px solid var(--color-border)", borderRadius: "12px" };
const H3: CSSProperties = { margin: "0 0 0.75rem", fontSize: "1.0625rem", fontWeight: 700 };

export default function CoverageTab({ data, choice, categoryNames }: { data: Coverage | null; choice: CoverageChoice; categoryNames: Record<string, string> }) {
  const href = (change: Partial<CoverageChoice>) => {
    const c = { ...choice, ...change };
    return `/admin?tab=coverage${c.goal !== 3 ? `&goal=${c.goal}` : ""}${c.km !== 25 ? `&km=${c.km}` : ""}${c.demo ? "&demo=1" : ""}${c.city ? `&city=${c.city}` : ""}`;
  };
  const pick = (label: string, options: { text: string; on: boolean; change: Partial<CoverageChoice> }[]) => (
    <nav aria-label={label} className="cover-pick">
      <span>{label}</span>
      {options.map((o) => <Link key={o.text} href={href(o.change)} scroll={false} aria-current={o.on ? "true" : undefined}>{o.text}</Link>)}
    </nav>
  );

  const heading = (
    <>
      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.25rem", fontWeight: 800 }}>Κάλυψη</h2>
      <p style={{ margin: "0 0 1.25rem", fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text-muted)" }}>
        Σε ποιες μεγάλες πόλεις λείπουν ποιοι επαγγελματίες, και από πού αξίζει να ξεκινήσεις.
      </p>
    </>
  );
  if (!data) return <div>{heading}<p role="alert">Δεν διαβάστηκε η κάλυψη. Άνοιξε ξανά τη σελίδα.</p></div>;

  const city    = data.cities.find((c) => c.id === choice.city) ?? null;
  const cityOf  = new Map(data.cities.map((c) => [c.id, c.name_el]));
  const counted = data.real + (choice.demo ? data.demo : 0);

  return (
    <div>
      <style>{`
        .cover-pick { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0 0 0.75rem; font-size: 0.875rem; }
        .cover-pick span { min-width: 11rem; color: var(--color-text-muted); }
        .cover-pick a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 0.875rem; border: 1.5px solid var(--color-border); border-radius: 99px; background: var(--color-bg-elevated); color: var(--color-text); font-weight: 600; text-decoration: none; }
        .cover-pick a[aria-current] { background: var(--color-primary-fill, var(--color-primary-dark)); border-color: var(--color-primary-fill, var(--color-primary-dark)); color: #fff; }
        .cover-list { margin: 0; padding: 0; list-style: none; counter-reset: place; }
        .cover-list li { display: flex; gap: 0.875rem; padding: 0.75rem 1.25rem; font-size: 0.9375rem; line-height: 1.5; counter-increment: place; }
        .cover-list li::before { content: counter(place); min-width: 1.5rem; font-weight: 800; color: var(--color-primary-text, var(--color-primary-dark)); text-align: right; }
        .cover-list li + li, .cover-table tr + tr td { border-top: 1px solid var(--color-border); }
        .cover-muted { color: var(--color-text-muted); font-size: 0.875rem; }
        .cover-table { width: 100%; border-collapse: collapse; font-size: 0.9375rem; }
        .cover-table th { padding: 0.75rem 1rem; text-align: right; font-size: 0.8125rem; font-weight: 600; color: var(--color-text-muted); border-bottom: 1px solid var(--color-border); vertical-align: bottom; }
        .cover-table td { padding: 0 1rem; height: 44px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .cover-table th:first-child, .cover-table td:first-child { text-align: left; }
        .cover-link { display: inline-flex; align-items: center; min-height: 44px; color: var(--color-primary-text, var(--color-primary-dark)); font-weight: 600; }
        @media (max-width: 640px) { .cover-pick span { min-width: 100%; } .cover-table th, .cover-table td { padding-left: 0.625rem; padding-right: 0.625rem; } .cover-wide { display: none; } }
      `}</style>
      {heading}

      {pick("Στόχος ανά υπηρεσία", COVERAGE_GOALS.map((goal) => ({ text: goal === 1 ? "1 άτομο" : `${goal} άτομα`, on: choice.goal === goal, change: { goal } })))}
      {pick("Απόσταση από το κέντρο", COVERAGE_KM.map((km) => ({ text: `${km} χλμ`, on: choice.km === km, change: { km } })))}
      {pick("Ποιοι μετράνε", [
        { text: "Μόνο πραγματικοί", on: !choice.demo, change: { demo: false } },
        { text: "Και τα φανταστικά προφίλ", on: choice.demo, change: { demo: true } },
      ])}

      <p style={{ margin: "1.25rem 0 1.5rem", padding: "0.875rem 1.125rem", borderRadius: "10px", backgroundColor: "var(--color-accent-bg)", fontSize: "0.9375rem", lineHeight: 1.6 }}>
        {counted === 0
          ? "Δεν υπάρχει ακόμα κανένας πραγματικός επαγγελματίας στο site, άρα λείπουν όλοι. Η σειρά παρακάτω λέει μόνο από πού να ξεκινήσεις."
          : choice.demo
          ? `Μετράνε και τα φανταστικά: ${data.real} πραγματικά και ${data.demo} φανταστικά προφίλ. Αυτή η εικόνα είναι παράδειγμα, όχι η αλήθεια.`
          : data.real === 1 ? "Μετράει το 1 πραγματικό προφίλ που φαίνεται στο site." : `Μετράνε τα ${data.real} πραγματικά προφίλ που φαίνονται στο site.`}
      </p>

      <section aria-labelledby="cover-first" style={{ marginBottom: "2rem" }}>
        <h3 id="cover-first" style={H3}>{city ? `Τι λείπει: ${city.name_el}` : "Ξεκίνα από εδώ"}</h3>
        {city && <p style={{ margin: "-0.5rem 0 0.5rem" }}><Link href={href({ city: null })} scroll={false} className="cover-link">Όλες οι πόλεις</Link></p>}
        {data.gaps.length === 0 ? (
          <p style={{ ...CARD, margin: 0, padding: "2rem 1.25rem", textAlign: "center" }}>Κάθε υπηρεσία έφτασε τον στόχο.</p>
        ) : (
          <ol className="cover-list" style={CARD}>
            {data.gaps.map((g) => (
              <li key={`${g.city} ${g.category}`}>
                <div>
                  <b>{categoryNames[g.category] ?? g.category}</b>{!city && <>, {cityOf.get(g.city) ?? g.city}</>}
                  <div className="cover-muted">
                    {g.have === 0 ? "Κανένας" : `${g.have} από ${data.goal}`}
                    {g.first_need && ", πρώτη ανάγκη"}
                    {g.asked > 0 && `, ${g.asked === 1 ? "τον ζήτησε 1 άνθρωπος" : `τον ζήτησαν ${g.asked} άνθρωποι`}`}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="cover-cities" style={{ marginBottom: "2rem" }}>
        <h3 id="cover-cities" style={H3}>Οι πόλεις</h3>
        <div style={{ ...CARD, overflowX: "auto" }}>
          <table className="cover-table">
            <thead><tr>
              <th scope="col">Πόλη</th><th scope="col" className="cover-wide">Κάτοικοι</th><th scope="col">Στον στόχο</th>
              <th scope="col" className="cover-wide">Λίγοι</th><th scope="col">Κανένας</th><th scope="col">Λείπουν από πρώτη ανάγκη</th>
            </tr></thead>
            <tbody>
              {data.cities.map((c) => (
                <tr key={c.id}>
                  <td><Link href={href({ city: c.id })} aria-current={c.id === city?.id ? "true" : undefined} className="cover-link">{c.name_el}</Link></td>
                  <td className="cover-wide">{people(c.people_k)}</td><td>{c.covered}</td>
                  <td className="cover-wide">{c.some}</td><td>{c.none}</td><td>{c.first_need_missing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details style={{ fontSize: "0.9375rem", lineHeight: 1.6 }}>
        <summary style={{ minHeight: "44px", cursor: "pointer", fontWeight: 600 }}>Πώς βγαίνει η σειρά</summary>
        <ul style={{ margin: 0, paddingLeft: "1.25rem" }}>
          <li>Εξετάζονται μόνο πόλεις με 30.000 κατοίκους και πάνω, από την απογραφή του 2021. Ένα χωριό δεν εμφανίζεται ποτέ.</li>
          <li>Πρώτα μπαίνουν οι υπηρεσίες πρώτης ανάγκης, όπως υδραυλικός και κλειδαράς. Τη λίστα τους την επιλέξαμε εμείς.</li>
          <li>Μετά μετράει πόσοι άνθρωποι μένουν στην πόλη και πόσοι επαγγελματίες λείπουν από τον στόχο.</li>
          <li>Όσοι ζήτησαν ειδοποίηση τους τελευταίους 6 μήνες ανεβάζουν τη θέση, το πολύ στο διπλάσιο. Η φόρμα δεν ζητά λογαριασμό, άρα κάποιοι μπορεί να μην είναι αληθινοί: μην ξοδέψεις χρήματα μόνο με αυτόν τον αριθμό.{data.elsewhere > 0 && ` Άλλα ${data.elsewhere} αιτήματα είναι για μέρη έξω από τη λίστα.`}</li>
          <li>Η απόσταση είναι σε ευθεία γραμμή, όχι από τον δρόμο. Όποιος έχει διαλέξει περιοχές μετράει εκεί που διάλεξε.</li>
        </ul>
      </details>
    </div>
  );
}
