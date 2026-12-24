// =============================================================
// lib/greeting.ts
// =============================================================
// "Γεια σου, Σάκη!" and not "Γεια σου, Σάκης!": in Greek a name changes
// when you call somebody. Only the endings whose rule is certain change;
// every other name stays as the person wrote it.
//   -ης, -ας       lose the ς:   Γιάννης > Γιάννη, Κώστας > Κώστα
//   -ος            > ο when the accent is right before it: Νίκο, Γιώργο
//                  > ε otherwise: Αλέξανδρε, Βασίλειε
// =============================================================
const VOWELS = /[αεηιουωάέήίόύώϊϋΐΰ]+/gi;

export function callName(name: string, locale: string): string {
  const said = name.trim();
  if (locale === "en" || /[\s-]/.test(said)) return said; // two names: each has its own rule, and one may be a surname
  if (/(ης|ας|ής|άς)$/.test(said)) return said.slice(0, -1);
  if (/ος$/.test(said)) {
    const before = said.slice(0, -2), last = before.match(VOWELS)?.at(-1) ?? "";
    return before + (/[άέήίόύώΐΰ]/i.test(last) || /^[ΆΈΉΊΌΎΏ]$/.test(last) ? "ο" : "ε");
  }
  return said;
}
