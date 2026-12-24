// =============================================================
// lib/new-members.ts
// =============================================================
// A place for people who have just joined. Lists are ordered by reviews,
// so somebody without any would always come last, on a page nobody opens,
// and could never get a first review.
//
// The rule: the order stays as it is, but every fifth place belongs to a
// new member, the nearest first. New means no reviews yet and registered
// in the last six months. The card says "Νέο μέλος στο Trustia", so the
// visitor knows why they are there.
//
// Only for the order that we chose. Whoever asks for the best rated, the
// cheapest or the nearest gets exactly that.
//
// The admin changes the number, or switches it off with 0, in the tab
// "Ρυθμίσεις" (platform_settings, key NEW_MEMBER_SETTING, migration 150).
// A search inside the database has to follow the same rule.
// =============================================================

export const NEW_FOR_DAYS = 183;
export const NEW_MEMBER_SETTING = "new_member_every";
/** Every how many places, when the setting cannot be read */
export const NEW_MEMBER_EVERY = 5;

/** The oldest registration that still counts as new */
export const newSince = (): Date => new Date(Date.now() - NEW_FOR_DAYS * 86_400_000);

export const isNewMember = (joined: string): boolean => new Date(joined) >= newSince();

interface Person { created_at: string; review_count: number; distanceKm?: number | null }

/** Puts a new member in every n-th place of an ordered list. Nobody is lost and nobody else changes order. */
export function withNewMembers<T extends Person>(ordered: T[], every: number): T[] {
  if (!(every >= 2)) return ordered;
  const isNew = (p: T) => !p.review_count && isNewMember(p.created_at);
  const fresh = ordered.filter(isNew).sort((a, b) =>
    (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || b.created_at.localeCompare(a.created_at));
  const rest = ordered.filter((p) => !isNew(p));

  const list: T[] = [];
  while (fresh.length > 0 && rest.length > 0)
    list.push((list.length + 1) % every === 0 ? fresh.shift()! : rest.shift()!);
  return [...list, ...rest, ...fresh];
}

/** The number the admin chose. Cached for five minutes, without the visitor's cookies */
export async function newMemberEvery(): Promise<number> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${url}/rest/v1/platform_settings?select=value&key=eq.${NEW_MEMBER_SETTING}`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
      next:    { revalidate: 300 },
    });
    const value: unknown = res.ok ? (await res.json())[0]?.value : undefined;
    return typeof value === "number" ? value : NEW_MEMBER_EVERY;
  } catch {
    return NEW_MEMBER_EVERY; // the search works without the setting too
  }
}
