// =============================================================
// lib/member-deals.ts
// =============================================================
// What the database answers about a price of one's own (migration 125).
// The rules in words: docs/member-prices.md
// =============================================================

/** my_membership(): what members see about themselves. Never a reason. */
export interface Membership {
  /** Null when noEnd */
  coveredUntil: string | null;
  noEnd:        boolean | null;
  free:         boolean;
  /** Their discount, while it runs */
  percent:      number | null;
  percentUntil: string | null;
  /** Holds one of the first 100 places */
  locked:       boolean;
  /** Was late: price and discount wait for a decision */
  paused:       boolean;
  canAsk:       boolean;
  asked:        boolean;
  nothingToPay: boolean;
  onTimeUntil:  string | null;
}

/** staff_deals(): the first page of the admin tab */
export interface DealsHome {
  places: number; taken: number; grace: number; helperDays: number;
  waiting: { id: string; name: string; lateDays: number; since: string; asked: boolean; brought: number }[];
  deals:   { id: string; name: string; percent: number | null; until: string | null; over: boolean }[];
}

/** staff_find_member() */
export interface FoundMember { id: string; name: string; category_id: string; city: string | null; made_up: boolean }

/** staff_member(): everything needed to decide about one person */
export interface MemberCard {
  id: string; name: string; slug: string | null; categoryId: string; city: string | null; joined: string;
  madeUp: boolean; own: boolean;
  coveredUntil: string | null; noEnd: boolean; subscriptionUntil: string | null;
  paid:    { times: number; total: number };
  brought: { people: number; active: number; paying: number };
  reviews: number; rating: number;
  /** The yearly plan */
  price:   { list: number; own: number } | null;
  deal:    { id: string; percent: number | null; until: string | null; reason: string; over: boolean } | null;
  /** When the place among the first 100 was taken */
  locked:  string | null;
  late:    { since: string; days: number; paused: boolean; askedAt: string | null; decision: "keep" | "let_go" | null; keepUntil: string | null; canUndo: boolean } | null;
  log:     { at: string; action: string; actor: string | null; details: { after?: Record<string, unknown> } | null }[];
}

export const greekDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("el-GR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Athens" });

/** "Δωρεάν" or "Έκπτωση 25%" */
export const dealName = (percent: number | null): string => (percent === null ? "Δωρεάν" : `Έκπτωση ${percent}%`);

export const DEAL_ACTIONS: Record<string, string> = {
  "deal.give": "Συμφωνία", "deal.stop": "Τέλος συμφωνίας", "deal.pause": "Δεν ανανέωσε εγκαίρως",
  "deal.keep": "Κράτησε την τιμή", "deal.let_go": "Δεν κράτησε την τιμή",
};
