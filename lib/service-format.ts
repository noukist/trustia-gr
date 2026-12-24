// =============================================================
// lib/service-format.ts
// =============================================================
// One way to write how long a service takes and what it costs.
//
// The profile said "3 ώρες · €50" and the booking form said
// "180 λεπτά · €50.00" for the same service. A customer who reads both
// within a minute should not have to check that they are the same job.
// Both places now call these two functions.
// =============================================================

/** Minutes as people say them: "45 λεπτά", "1 ώρα", "3 ώρες", "1 ώρ. 30 λεπτ." */
export function formatDuration(minutes: number, locale: string): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (locale === "en") {
    if (minutes < 60) return `${minutes} min`;
    if (m === 0) return h === 1 ? "1 hour" : `${h} hours`;
    return `${h}h ${m}m`;
  }
  if (minutes < 60) return `${minutes} λεπτά`;
  if (m === 0) return h === 1 ? "1 ώρα" : `${h} ώρες`;
  return `${h} ώρ. ${m} λεπτ.`;
}

/**
 * An amount in euro without empty cents: "€50", and "€12.50" only when
 * there are cents to show. Zero is not handled here: each place has its own
 * word for a free service.
 */
export function formatEuro(amount: number): string {
  const value = Number(amount);
  return `€${Number.isInteger(value) ? value : value.toFixed(2)}`;
}
