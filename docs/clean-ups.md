# Clean-ups that wait

Written 24 December 2026, after a review of the whole code. **After the dark theme (PR 47) is merged**: these touch
the same files. Each step is 10-15 minutes, changes nothing that a visitor sees, and ends with `npm run check:all`.

## Worth doing, in this order
1. **Done: search by service name asked for everyone**, and "open today" was read for the whole country on every search.
   Migration 170 answers in the database (`lib/search-professionals.ts`). With 10,000 professionals on a copy: a typed service
   from 820 to 156 thousandths of a second, a trade in Athens from 264 to 96, only a place from 604 to 198. Checked on 1,190
   pages against the old search: the same people, order, words and numbers. The tools are not in the repository, the rules are
   held by `tests/copy/29-search-in-database.spec.ts`.
2. **The page of an area** (`/[category]/[area]`) still reads all of a trade and applies the same rules in TypeScript.
   Let it ask `search_professionals()` too, then `withNewMembers()` has one home.
3. **Prices are read out of free text** (`first_number()`). Sorting by price is a guess when someone writes "20-50€ + ΦΠΑ".
   Steps: a number column filled from the text; the form asks for the number; sort in the database.
4. **The three largest pages**: professional registration (1,392 lines), dashboard (1,315), profile (1,238).
   One step of the form, or one section, per file. Start with registration: it is where a mistake costs a person.
5. **The stars are written four times** (search, profile, city page, reviews tab). One `components/ui/Stars.tsx`.
6. **Leftovers in `lib/constants.ts`**: DEMO_PROFESSIONALS and DEMO_REVIEWS, about 260 lines that nothing uses.

7. **Facts that live in two places.** The table in `docs/architecture.md`, one row per step, from the top.

## The admin and the dashboard, measured with 10,000 professionals, 52,000 bookings and 8,000 messages
Migration 096 and the bookings tab fixed the worst. What is left, slowest first (times on a copy, after 096):
1. **Admin, overview: 1.5 seconds.** It reads every professional to count them and show five. Let a database function
   count, and ask for five.
2. **Admin, professionals: 1 second.** Same reading, then search and pages in JavaScript. Ask for one page of 25, with
   the search and the filter in the database.
3. **Admin, reports: 1 MB with 1,000 open reports**, and Supabase cuts the list at 1,000 without a word. Pages, like the inbox.
4. **Dashboard: a professional sees their last 50 reviews and last 50 closed bookings**, and cannot reach older ones.
   A "show older" link on both (`?before=`).
Inbox, history, categories, staff, settings: under 0.1 seconds.

## Not worth doing now
- Moving 2,000 inline styles to Tailwind: months of risk, nothing to see.
- A cache in front of the database: with 10,000 professionals on a copy every page took under 0.7 seconds.
- TypeScript 7, ESLint 10, Stripe 23: big versions, no known hole today (`npm audit`: 0). The small updates can go together, once.

## What gives way first as use grows
1. Emails: Resend's free plan sends 100 a day, sign-up emails included.
2. Supabase's 5 GB a month, because of item 1 above.
3. The clock of the errors: nobody is told when something fails, and Vercel keeps its log for one hour.
