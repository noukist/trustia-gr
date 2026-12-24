// =============================================================
// lib/report-order.ts
// =============================================================
// In which order staff reads the reports on a day with many. First what
// can hurt somebody, then what belongs to somebody else, then the rest.
// Within the same step the oldest first: it has waited the longest.
// =============================================================

const FIRST: string[][] = [
  ["danger", "customer_danger"],
  ["identity", "customer_abuse"],
  ["personal_info"],
];


/** 0 is the most urgent */
export function urgency(reason: string): number {
  const step = FIRST.findIndex((reasons) => reasons.includes(reason));
  return step === -1 ? FIRST.length : step;
}

/** Reports that wait come first, by urgency; the finished ones after them, newest first */
export function byUrgency<T extends { reason: string; status: string; created_at: string }>(reports: T[]): T[] {
  const waits = (r: T) => r.status === "pending";
  return [...reports].sort((a, b) =>
    Number(waits(b)) - Number(waits(a))
    || (waits(a) ? urgency(a.reason) - urgency(b.reason) || a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at)));
}
