// =============================================================
// lib/supabase/fetch-all.ts
// =============================================================
// Supabase returns at most 1000 rows per request, and says nothing
// about the rest. This asks for the next 1000 until there are none.
// Give the query a fixed order (e.g. by id last), so that no row is
// skipped or read twice between requests.
// =============================================================

const BATCH = 1000;

interface Page<T> { data: T[] | null; error: { message: string } | null }

/** `page(from, to)` must return the query with .range(from, to). Stops at `max` rows. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  max = 10_000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  for (let from = 0; from < max; from += BATCH) {
    const { data, error } = await page(from, from + BATCH - 1);
    if (error) return { data: all, error };
    all.push(...(data ?? []));
    if (!data || data.length < BATCH) break;
  }
  return { data: all, error: null };
}
