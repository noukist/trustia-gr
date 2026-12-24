// tests/unit/lib.ts
// What the unit tests share: a clock that stands still, and readable spaces.

/** Runs `check` as if it were this moment ("2026-12-24T21:00:00Z") */
export function at<T>(moment: string, check: () => T): T {
  const Real = globalThis.Date;
  const now = new Real(moment).getTime();
  class Still extends Real {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [now]) as [number]));
    }
    static now() { return now; }
  }
  globalThis.Date = Still as DateConstructor;
  try { return check(); } finally { globalThis.Date = Real; }
}

/** "12 €" is written with a space that does not break the line. Tests read better with an ordinary one */
export const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, " ");

export const el = (greek: string): string => greek;
export const en = (_greek: string, english: string): string => english;
