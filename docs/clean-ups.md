# Clean-ups that wait

Written 24 December 2026, after a review of the whole code. **After the dark theme (PR 47) is merged**: these touch
the same files. Each step is 10-15 minutes, changes nothing that a visitor sees, and ends with `npm run check:all`.

## Worth doing, in this order
1. **Search by service name asks for everyone.** `services/page.tsx` reads every matching service, then every
   professional, and shows 24. With 10,000 professionals: about 30 requests and 1 MB (compressed) per search, measured on a copy. Supabase's free 5 GB
   a month would last about 5,000 such searches. Steps: a database function that takes the filters and returns one
   page and the total; the page uses it for the name search; then for the rest.
2. **"Open today" is read for the whole country** on every search (`lib/open-today.ts`). Ask only for the people shown,
   except when the filter "today" is on.
3. **Prices are read out of free text** (`parsePrice`). Sorting by price is a guess when someone writes "20-50€ + ΦΠΑ".
   Steps: a number column filled from the text; the form asks for the number; sort in the database.
4. **The three largest pages**: professional registration (1,392 lines), dashboard (1,315), profile (1,238).
   One step of the form, or one section, per file. Start with registration: it is where a mistake costs a person.
5. **The stars are written four times** (search, profile, city page, reviews tab). One `components/ui/Stars.tsx`.
6. **Leftovers in `lib/constants.ts`**: DEMO_PROFESSIONALS and DEMO_REVIEWS, about 260 lines that nothing uses.

## Not worth doing now
- Moving 2,000 inline styles to Tailwind: months of risk, nothing to see.
- A cache in front of the database: with 10,000 professionals on a copy every page took under 0.7 seconds.
- TypeScript 7, ESLint 10, Stripe 23: big versions, no known hole today (`npm audit`: 0). The small updates can go together, once.

## What gives way first as use grows
1. Emails: Resend's free plan sends 100 a day, sign-up emails included.
2. Supabase's 5 GB a month, because of item 1 above.
3. The clock of the errors: nobody is told when something fails, and Vercel keeps its log for one hour.
